import {networkInterfaces} from 'node:os';
import {spawn,execFile} from 'node:child_process';
import {join} from 'node:path';
import {OAuthAccounts,PublicError} from '../bridge/oauth';
import {createBridge,isPrivate} from '../bridge/server';

async function main(){
 const accounts=new OAuthAccounts(process.env.PICKWISE_DATA_DIR);await accounts.load();
 const port=Number(process.env.PICKWISE_PORT||8787);
 if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('PICKWISE_PORT must be between 1024 and 65535.');
 let host=process.env.PICKWISE_LAN_IP;
 if(!host){
  try{
   const candidates=Object.entries(networkInterfaces()).flatMap(([name,addresses])=>(addresses||[]).filter(a=>a.family==='IPv4'&&!a.internal).map(a=>({name,address:a.address})));
   candidates.sort((a,b)=>Number(/virtual|docker|vethernet|wsl|loopback/i.test(a.name))-Number(/virtual|docker|vethernet|wsl|loopback/i.test(b.name)));
   host=candidates.find(a=>/^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[01])\./.test(a.address))?.address;
  }catch{throw new Error('Could not detect the PC LAN address. Set PICKWISE_LAN_IP to this PC private Wi-Fi IPv4 address and try again.');}
 }
 if(!host||!isPrivate(host))throw new Error('No private Wi-Fi/LAN IPv4 address found. Connect this PC and iPhone to the same private Wi-Fi.');
 const bridge=createBridge(accounts);
 await new Promise<void>((resolve,reject)=>{bridge.server.once('error',reject);bridge.server.listen(port,'0.0.0.0',()=>resolve());});
 const url='http://127.0.0.1:'+port;
 console.log('\nPickwise 1.5.0 - ChatGPT plan connection (no API key)');
 console.log('PC login page: '+url);
 console.log('iPhone PC address: http://'+host+':'+port);
 console.log('iPhone pairing code: '+bridge.pairingCode()+' (10 minutes, one use)');
 console.log('Turn OFF extra credit usage in ChatGPT Settings > Usage.');
 console.log('Keep this window and the PC login page open. Use a trusted private Wi-Fi.\n');
 const opener=process.platform==='win32'?'rundll32.exe':process.platform==='darwin'?'open':'xdg-open';
 const args=process.platform==='win32'?['url.dll,FileProtocolHandler',url]:[url];
 execFile(opener,args,()=>{});
 const tunnel=process.argv.includes('--tunnel');
 if(tunnel)console.log('Expo tunnel changes only the development bundle connection. The ChatGPT PC bridge still requires the same Wi-Fi.');
 const child=spawn(process.execPath,[join(process.cwd(),'node_modules','expo','bin','cli'),'start',tunnel?'--tunnel':'--lan'],{stdio:'inherit',env:{...process.env,EXPO_PUBLIC_PICKWISE_BRIDGE_URL:'http://'+host+':'+port}});
 const stop=()=>{child.kill();bridge.close();};process.once('SIGINT',stop);process.once('SIGTERM',stop);
 child.once('error',()=>{bridge.close();console.error('Expo could not start. Run setup-windows.cmd again.');process.exitCode=1;});
 child.once('exit',code=>{bridge.close();process.exitCode=code||0;});
}
main().catch(e=>{console.error(e instanceof PublicError?e.message:(e as NodeJS.ErrnoException).code==='EADDRINUSE'?'Port 8787 is already in use. Close the previous Pickwise window and try again.':'Pickwise could not start: '+(e instanceof Error?e.message:'unknown error'));process.exitCode=1;});
