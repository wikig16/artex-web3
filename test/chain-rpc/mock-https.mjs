import { EventEmitter } from 'node:events';
export const IPV4 = '93.184.216.34';
export const IPV6 = '2606:4700:4700::1111';
export const endpoint = Object.freeze({ hostname:'rpc.public-provider.com', port:443 });
export const pins = [{ address:IPV4,family:4 }];
export function mockHttps({ text='{}', status=200, headers={}, chunks, remote=IPV4, authorized=true, hang=false, complete=true, responseError, requestError, onRequest } = {}) {
  const calls=[]; const state={destroyed:0};
  const request=(options, callback)=>{
    const req=new EventEmitter();
    req.destroy=()=>{state.destroyed++;};
    req.end=body=>{
      calls.push({options,body});
      queueMicrotask(()=>{
        try {
          onRequest?.(options,body);
          if(requestError){req.emit('error',new Error(requestError));return;}
          const socket=new EventEmitter();socket.remoteAddress=remote;socket.authorized=authorized;
          req.emit('socket',socket);socket.emit('secureConnect');
          if(hang)return;
          const res=new EventEmitter();res.headers={'content-type':'application/json',...headers};res.statusCode=status;res.complete=false;res.destroyed=false;
          res.destroy=()=>{res.destroyed=true;state.destroyed++;};
          callback(res);
          if(res.destroyed)return;
          if(responseError){res.emit('error',new Error(responseError));return;}
          for(const part of chunks??[Buffer.from(text)]) { if(res.destroyed)break; res.emit('data',part); }
          if(res.destroyed)return;
          res.complete=complete;
          res.emit('end');res.emit('close');
        } catch(error) {req.emit('error',error);}
      });
    };
    return req;
  };
  return {request,calls,state};
}
export function rpc(result) { return {jsonrpc:'2.0',id:1,result}; }
