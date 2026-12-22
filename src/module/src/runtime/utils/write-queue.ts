type Write = () => Promise<unknown>

interface FileWrites {
  pending?: Write
  timer?: ReturnType<typeof setTimeout>
  writing: boolean
}

export interface WriteQueueOptions {
  delay: number
  onError: (fsPath: string, error: unknown) => void
}

export function createWriteQueue({ delay, onError }: WriteQueueOptions) {
  const files = new Map<string, FileWrites>()

  function enqueue(fsPath: string, write: Write) {
    const file = files.get(fsPath) ?? { writing: false }
    files.set(fsPath, file)
    file.pending = write
    clearTimeout(file.timer)
    file.timer = setTimeout(() => {
      file.timer = undefined
      flush(fsPath, file)
    }, delay)
  }

  async function flush(fsPath: string, file: FileWrites) {
    const write = file.pending
    if (file.writing || !write) {
      return
    }

    file.pending = undefined
    file.writing = true
    await write().catch(error => onError(fsPath, error))
    file.writing = false

    if (file.timer) {
      return
    }
    if (file.pending) {
      flush(fsPath, file)
    }
    else {
      files.delete(fsPath)
    }
  }

  return { enqueue }
}
