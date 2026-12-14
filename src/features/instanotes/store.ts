import fs from "fs";
import path from "path";

import { jobsFile } from "./config";
import { Job } from "./types";

// Jobs persist to one JSON file. Volume is tiny (one entry per saved reel), and a single
// in-process queue is the only writer, so a write-temp-then-rename is enough.
export class JobStore {
  private jobs = new Map<string, Job>();

  constructor() {
    try {
      const raw = fs.readFileSync(jobsFile(), "utf8");
      const list: Job[] = JSON.parse(raw);
      list.forEach((job) => this.jobs.set(job.shortcode, job));
    } catch (error: any) {
      if (error?.code !== "ENOENT") console.error("[instanotes] could not read jobs.json", error);
    }
    // Jobs that were mid-flight when the process stopped go back to the queue.
    Array.from(this.jobs.values()).forEach((job) => {
      if (["downloading", "transcribing", "writing"].includes(job.status)) {
        job.status = "queued";
      }
    });
    this.flush();
  }

  get(shortcode: string): Job | undefined {
    return this.jobs.get(shortcode);
  }

  all(): Job[] {
    return Array.from(this.jobs.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  upsert(job: Job): Job {
    job.updatedAt = new Date().toISOString();
    this.jobs.set(job.shortcode, job);
    this.flush();
    return job;
  }

  update(shortcode: string, patch: Partial<Job>): Job | undefined {
    const job = this.jobs.get(shortcode);
    if (!job) return undefined;
    Object.assign(job, patch);
    return this.upsert(job);
  }

  nextRunnable(now = Date.now()): Job | undefined {
    return Array.from(this.jobs.values())
      .filter((job) => job.status === "queued")
      .filter((job) => !job.notBefore || Date.parse(job.notBefore) <= now)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
  }

  private flush() {
    const file = jobsFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.all(), null, 2));
    fs.renameSync(tmp, file);
  }
}
