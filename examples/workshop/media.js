import { digest, maxBytes } from './objects.js'
import { render, canFilm } from './render.js'
import { fail } from './validation.js'

// Every address names an approved revision, never a storage object. Keep a
// manifest of derived blobs even after deletion so failed cleanup can retry.
const renderer = 1
export class Media {
  constructor(repo, store, { video = true, draw = render } = {}) {
    Object.assign(this, { repo, store, video, draw })
    this.jobs = new Map()
    this.movies = Promise.resolve()
    // A rebuild can produce different bytes. Record the old hash in the
    // same SQLite statement that replaces it, even on an existing database.
    repo.db.exec(`CREATE TABLE IF NOT EXISTS media (
      project TEXT NOT NULL, revision INTEGER NOT NULL, file TEXT NOT NULL,
      renderer INTEGER NOT NULL, hash TEXT NOT NULL,
      PRIMARY KEY(project,revision,file,renderer)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS retired_media (
      project TEXT NOT NULL, hash TEXT NOT NULL, PRIMARY KEY(project,hash)
    ) STRICT;
    CREATE TRIGGER IF NOT EXISTS retire_media AFTER UPDATE OF hash ON media
    WHEN OLD.hash <> NEW.hash BEGIN
      INSERT INTO retired_media VALUES (OLD.project, OLD.hash) ON CONFLICT DO NOTHING;
    END;`)
  }
  offersVideo(scene) {
    return this.video && canFilm(scene)
  }
  async get(scene, file) {
    if (file === 'tour.mp4' && !this.offersVideo(scene))
      fail(404, 'video', 'Use the poster for this district.')
    const key = [scene.id, scene.revision, file, renderer]
    const name = key.join('/')
    if (this.jobs.has(name)) return this.jobs.get(name)
    if (this.jobs.size >= 12) fail(429, 'busy', 'Previews are busy. Try again in a minute.')
    const job = this.load(scene, file, key).finally(() => this.jobs.delete(name))
    this.jobs.set(name, job)
    return job
  }
  async load(scene, file, key) {
    const { id } = scene
    const movie = file === 'tour.mp4'
    const type = movie ? 'video/mp4' : 'image/png'
    const cached = this.repo.one(
      'SELECT hash FROM media WHERE project=? AND revision=? AND file=? AND renderer=?',
      ...key,
    )
    if (cached) {
      try {
        const bytes = await this.store.get(id, cached.hash)
        if (bytes) {
          this.repo.project(id)
          return { bytes, type }
        }
      } catch (error) {
        if (error.status === 404) throw error
        console.warn('Workshop will rebuild a missing or damaged preview.')
      }
    }
    const draw = () => {
      this.repo.project(id)
      return this.draw(scene, file)
    }
    let bytes
    if (movie) {
      const job = this.movies.then(draw)
      this.movies = job.then(
        () => {},
        () => {},
      )
      bytes = await job
    } else bytes = await draw()
    this.repo.project(id)
    if (bytes.length > maxBytes) fail(413, 'size', 'This preview is too large.')
    const hash = digest(bytes)
    // A sweep may have started removing these same bytes before this job
    // began. Let that deletion settle before writing the new copy.
    if (this.removing?.id === id && this.removing.hash === hash) {
      await Promise.allSettled([this.removing.job])
      this.repo.project(id)
    }
    this.repo.run(
      `INSERT INTO media VALUES (?,?,?,?,?)
      ON CONFLICT(project,revision,file,renderer) DO UPDATE SET hash=excluded.hash`,
      ...key,
      hash,
    )
    try {
      await this.store.put(id, hash, bytes, type)
    } catch {
      console.warn('Workshop served generated media without caching it. Check object storage.')
    }
    this.repo.project(id)
    return { bytes, type }
  }
  async purge() {
    if (this.cleaning) return this.cleaning
    this.cleaning = this.sweep().finally(() => {
      this.cleaning = undefined
    })
    return this.cleaning
  }
  async sweep() {
    const failures = []
    const keys = this.repo.all(
      `SELECT project,hash FROM media
      WHERE NOT EXISTS (SELECT 1 FROM projects WHERE id=media.project) OR renderer<>?
      UNION SELECT project,hash FROM retired_media`,
      renderer,
    )
    for (const { project: id, hash } of keys) {
      if ([...this.jobs.keys()].some((name) => name.startsWith(id + '/'))) continue
      const live = this.repo.one(
        `SELECT 1 FROM media JOIN projects ON projects.id=media.project
        WHERE project=? AND hash=? AND renderer=?`,
        id,
        hash,
        renderer,
      )
      if (!live) {
        try {
          this.removing = { id, hash, job: this.store.remove(id, hash) }
          await this.removing.job
        } catch (error) {
          failures.push(error)
          continue
        } finally {
          this.removing = undefined
        }
      }
      this.repo.run(
        `DELETE FROM media WHERE project=? AND hash=? AND
        (NOT EXISTS (SELECT 1 FROM projects WHERE id=media.project) OR renderer<>?)`,
        id,
        hash,
        renderer,
      )
      this.repo.run('DELETE FROM retired_media WHERE project=? AND hash=?', id, hash)
    }
    if (failures.length) {
      const count = failures.length
      throw new AggregateError(failures, `Couldn’t remove ${count} cached preview${count === 1 ? '' : 's'}.`)
    }
  }
  async drain() {
    await Promise.allSettled([...this.jobs.values(), this.cleaning])
  }
}
