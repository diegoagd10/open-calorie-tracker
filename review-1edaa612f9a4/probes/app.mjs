import {resolve} from 'node:path'
const {createApp}=await import(resolve(process.argv[2],'dist/app.js'))
const app=await createApp()
await app.listen(0,'127.0.0.1')
process.send(await app.getUrl())
process.on('message',async ()=>{await app.close();process.exit(0)})
process.on('disconnect',()=>process.exit(1))
