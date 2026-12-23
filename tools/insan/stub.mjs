globalThis.window=globalThis; globalThis.self=globalThis;
const el=()=>({style:{},addEventListener(){},removeEventListener(){},set src(v){},getContext:()=>null});
globalThis.document={createElementNS:el,createElement:el};
globalThis.FileReader=class{readAsArrayBuffer(b){b.arrayBuffer().then(r=>{this.result=r;this.onloadend?.()})}readAsDataURL(b){b.arrayBuffer().then(r=>{this.result='data:application/octet-stream;base64,'+Buffer.from(r).toString('base64');this.onloadend?.()})}};
