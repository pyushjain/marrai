import {buildApp} from './app.ts';
import {config} from './config.ts';
const app=await buildApp();
for(const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>void app.close());
await app.listen({port:config.PORT,host:'0.0.0.0'});
