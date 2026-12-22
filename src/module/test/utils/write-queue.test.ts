import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createWriteQueue } from '../../src/runtime/utils/write-queue'

interface StartedWrite {
  fsPath: string
  content: string
  succeed: () => Promise<void>
  fail: (error: Error) => Promise<void>
}

function setup() {
  const started: StartedWrite[] = []
  const disk = new Map<string, string>()
  const errors: Array<{ fsPath: string, error: unknown }> = []
  const queue = createWriteQueue({ delay: 100, onError: (fsPath, error) => errors.push({ fsPath, error }) })

  function save(fsPath: string, content: string) {
    queue.enqueue(fsPath, () => new Promise<void>((resolve, reject) => {
      started.push({
        fsPath,
        content,
        succeed: async () => {
          disk.set(fsPath, content)
          resolve()
          await vi.advanceTimersByTimeAsync(0)
        },
        fail: async (error) => {
          reject(error)
          await vi.advanceTimersByTimeAsync(0)
        },
      })
    }))
  }

  return { started, disk, errors, save }
}

describe('createWriteQueue', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('writes a burst of edits to one file once, with the last content', async () => {
    const { started, save } = setup()

    save('a.md', 'one')
    await vi.advanceTimersByTimeAsync(50)
    save('a.md', 'two')
    await vi.advanceTimersByTimeAsync(99)
    expect(started).toHaveLength(0)

    await vi.advanceTimersByTimeAsync(1)
    expect(started.map(write => write.content)).toEqual(['two'])
  })

  it('writes two files saved within the delay', async () => {
    const { started, disk, save } = setup()

    save('a.md', 'a')
    save('b.md', 'b')
    await vi.advanceTimersByTimeAsync(100)
    await Promise.all(started.map(write => write.succeed()))

    expect(Object.fromEntries(disk)).toEqual({ 'a.md': 'a', 'b.md': 'b' })
  })

  it('keeps one write in flight per file and folds later edits into one follow-up write', async () => {
    const { started, disk, save } = setup()

    save('a.md', 'one')
    await vi.advanceTimersByTimeAsync(100)
    save('a.md', 'two')
    await vi.advanceTimersByTimeAsync(150)
    save('a.md', 'three')
    await vi.advanceTimersByTimeAsync(150)
    expect(started.map(write => write.content)).toEqual(['one'])

    await started[0]!.succeed()
    expect(started.map(write => write.content)).toEqual(['one', 'three'])

    await started[1]!.succeed()
    expect(disk.get('a.md')).toBe('three')
  })

  it('waits for the delay of an edit made during a write before writing it', async () => {
    const { started, save } = setup()

    save('a.md', 'one')
    await vi.advanceTimersByTimeAsync(100)
    save('a.md', 'two')
    await started[0]!.succeed()
    expect(started).toHaveLength(1)

    await vi.advanceTimersByTimeAsync(100)
    expect(started.map(write => write.content)).toEqual(['one', 'two'])
  })

  it('reports a failed write and still writes the next edit', async () => {
    const { started, disk, errors, save } = setup()
    const error = new Error('timeout')

    save('a.md', 'one')
    await vi.advanceTimersByTimeAsync(100)
    await started[0]!.fail(error)
    expect(errors).toEqual([{ fsPath: 'a.md', error }])

    save('a.md', 'two')
    await vi.advanceTimersByTimeAsync(100)
    await started[1]!.succeed()
    expect(disk.get('a.md')).toBe('two')
  })
})
