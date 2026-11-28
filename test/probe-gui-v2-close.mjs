// Close the GUI verification space.
const task = await takeOverTaskSpace('dsh-v2-settings-check')
await task.finish({ keep: [] })
console.log('CLOSED:dsh-v2-settings-check')
