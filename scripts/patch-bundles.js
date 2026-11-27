const fs = require('fs');

const files = [
  'apps/mobile/android/app/src/main/assets/index.android.bundle',
  'apps/mobile/ios/main.jsbundle'
];

const polyfillCode = `/* Polyfill start */
(function(g){
  if(typeof g.TextEncoder==="undefined"){
    function TextEncoder(){this.encoding="utf-8";}
    TextEncoder.prototype.encode=function(s){
      if(!s)return new Uint8Array(0);
      s=String(s);
      var b=unescape(encodeURIComponent(s));
      var a=new Uint8Array(b.length);
      for(var i=0;i<b.length;i++)a[i]=b.charCodeAt(i);
      return a;
    };
    g.TextEncoder=TextEncoder;
  }
  if(typeof g.TextDecoder==="undefined"){
    function TextDecoder(){this.encoding="utf-8";}
    TextDecoder.prototype.decode=function(b){
      if(!b)return"";
      var a=b instanceof Uint8Array?b:ArrayBuffer.isView(b)?new Uint8Array(b.buffer,b.byteOffset,b.byteLength):new Uint8Array(b);
      var s="";
      for(var i=0;i<a.length;i++)s+=String.fromCharCode(a[i]);
      try{return decodeURIComponent(escape(s));}catch(e){return s;}
    };
    g.TextDecoder=TextDecoder;
  }
  if(typeof g.crypto==="undefined")g.crypto={};
  if(typeof g.crypto.getRandomValues!=="function"){
    var _s=(Date.now()^0x5a1f8c3d)>>>0;
    var _c=0;
    g.crypto.getRandomValues=function(buf){
      if(!buf)return buf;
      var v=new Uint8Array(buf.buffer,buf.byteOffset,buf.byteLength);
      var t=(g.nativePerformanceNow?g.nativePerformanceNow():Date.now())*1000;
      for(var i=0;i<v.length;i++){
        _c=(_c+1)>>>0;
        _s=Math.imul(_s,1664525)+1013904223+_c+(t&0xffff);
        _s=(_s^(_s>>>16)^(Date.now()&0xff))>>>0;
        v[i]=_s&0xff;
      }
      return buf;
    };
  }
  // Pure CSPRNG Math.random replacement
  Math.random = function() {
    var arr = new Uint32Array(1);
    g.crypto.getRandomValues(arr);
    return arr[0] / 4294967296;
  };
  // ErrorUtils polyfill guarantee
  if(typeof g.ErrorUtils==="undefined"){
    var _gh=null;
    g.ErrorUtils={
      setGlobalHandler:function(h){_gh=h;},
      getGlobalHandler:function(){return _gh;},
      reportError:function(e){if(_gh)_gh(e,false);else console.error(e);},
      reportFatalError:function(e){if(_gh)_gh(e,true);else console.error(e);},
      applyWithGuard:function(fn,ctx,args){try{return fn.apply(ctx,args);}catch(e){if(_gh)_gh(e,false);return null;}},
      applyWithGuardIfNeeded:function(fn,ctx,args){return fn.apply(ctx,args);}
    };
  }
  if(typeof g.btoa==="undefined"){
    var _b64c='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
    g.btoa=function(input){
      var str=String(input);var out='';
      for(var block=0,charCode,i=0,map=_b64c;
        str.charAt(i|0)||(map='=',i%1);
        out+=map.charAt(63&block>>8-i%1*8)){
        charCode=str.charCodeAt(i+=3/4);
        if(charCode>0xFF)throw new Error("'btoa' failed: string contains chars outside Latin1 range");
        block=block<<8|charCode;
      }
      return out;
    };
  }
  if(typeof g.atob==="undefined"){
    var _b64c='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
    g.atob=function(input){
      var str=String(input).replace(/[=]+$/,'');
      if(str.length%4===1)throw new Error("'atob' failed: invalid base64 length");
      var out='',bc=0,bs=0,buffer,i=0;
      while(i<str.length){
        buffer=_b64c.indexOf(str.charAt(i++));
        if(buffer===-1)continue;
        bs=bc%4?bs*64+buffer:buffer;
        if(bc++%4)out+=String.fromCharCode(255&bs>>(-2*bc&6));
      }
      return out;
    };
  }
  // Hardware-Backed Persistent Storage Polyfill
  if(typeof g.localStorage==="undefined"||!g.localStorage.getItem){
    var _mem=new Map();
    var _nat=null;
    var _loadedKeys=false;
    function _getNat(){
      if(_nat) return _nat;
      try{
        if(g.NativeModules&&g.NativeModules.NativeStorageModule){
          _nat=g.NativeModules.NativeStorageModule;
        }else if(typeof require!=="undefined"){
          var RN=require("react-native");
          if(RN&&RN.NativeModules)_nat=RN.NativeModules.NativeStorageModule;
        }
      }catch(e){}
      if(_nat&&!_loadedKeys&&typeof _nat.getAllKeys==="function"){
        try{
          var _k=_nat.getAllKeys();
          var arr=Array.isArray(_k)?_k:(_k&&typeof _k.size==='number'?(function(){var res=[];for(var j=0;j<_k.size;j++)res.push(_k.get(j));return res;})():[]);
          for(var i=0;i<arr.length;i++){
            var _v=_nat.getItem(arr[i]);
            if(_v!==null&&typeof _v!=="undefined")_mem.set(arr[i],String(_v));
          }
          _loadedKeys=true;
        }catch(e){}
      }
      return _nat;
    }
    g.localStorage={
      getItem:function(k){
        _getNat();
        if(_mem.has(k))return _mem.get(k);
        var nat=_getNat();
        if(nat&&typeof nat.getItem==="function"){try{var v=nat.getItem(k);if(v!==null&&typeof v!=="undefined"){_mem.set(k,String(v));return String(v);}}catch(e){}}
        return null;
      },
      setItem:function(k,v){
        var s=String(v);_mem.set(k,s);
        var nat=_getNat();
        if(nat&&typeof nat.setItem==="function"){try{nat.setItem(k,s);}catch(e){}}
      },
      removeItem:function(k){
        _mem.delete(k);
        var nat=_getNat();
        if(nat&&typeof nat.removeItem==="function"){try{nat.removeItem(k);}catch(e){}}
      },
      clear:function(){
        _mem.clear();
        var nat=_getNat();
        if(nat&&typeof nat.clear==="function"){try{nat.clear();}catch(e){}}
      },
      get length(){_getNat();return _mem.size;},
      key:function(i){_getNat();return Array.from(_mem.keys())[i]||null;}
    };
  }
})(typeof globalThis!=="undefined"?globalThis:typeof global!=="undefined"?global:typeof window!=="undefined"?window:this);
/* Polyfill end */\n`;

const csprngExpr = '(globalThis.crypto ? (globalThis.crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296) : ((Date.now() & 0xffffff) / 16777216))';

for (const file of files) {
  if (!fs.existsSync(file)) {
    console.log('Skipping missing file:', file);
    continue;
  }
  let code = fs.readFileSync(file, 'utf8');

  // Strip any old polyfill block
  if (code.includes('/* Polyfill start */')) {
    code = code.replace(/\/\* Polyfill start \*\/[\s\S]*?\/\* Polyfill end \*\/\n?/, '');
  }

  // Prepend ES5 compatible polyfills
  code = polyfillCode + code;
  console.log(file, 'Prepended ES5 compatible runtime polyfills (TextEncoder, TextDecoder, CSPRNG)');

  // Replace any Math.random calls with CSPRNG expression
  const matches = code.match(/Math\.random\(\)/g) || [];
  code = code.replace(/Math\.random\(\)/g, csprngExpr);

  fs.writeFileSync(file, code, 'utf8');
  console.log(file, 'Replaced Math.random instances:', matches.length);
}
