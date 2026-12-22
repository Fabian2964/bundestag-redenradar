// Einmalig benutzt, um docs/modell aus Xenova/multilingual-e5-small zu erzeugen. Braucht protobufjs, onnx.proto und vok.json (Liste der in den Reden benutzten Tokens).
// kürzt Vokabular: alle in den Reden benutzten Tokens + alle, die in deutschem/lateinischem Text häufig sind (Rang < 60000 und lateinische Zeichen)
const pb=require("protobufjs"),fs=require("fs");
const tj=JSON.parse(fs.readFileSync("modell/tokenizer.json","utf8")),V=tj.model.vocab,used=new Set(JSON.parse(fs.readFileSync("vok.json")));
const keep=[];V.forEach(([t],i)=>{if(i<4||i===250001||used.has(i)||/^▁?[a-zäöüß\dA-ZÄÖÜ§€%.,\-–]{1,2}$/.test(t)||(i<30000&&/^▁?[a-zäöüßA-ZÄÖÜ]+$/.test(t)))keep.push(i)});
console.log("behalten",keep.length);
const Root=pb.loadSync("onnx.proto"),M=Root.lookupType("onnx.ModelProto"),m=M.decode(fs.readFileSync("modell/model_quantized.onnx"));
const e=m.graph.initializer.find(i=>i.name==="embeddings.word_embeddings.weight_quantized"),d=384,neu=Buffer.alloc(keep.length*d);
keep.forEach((a,b)=>Buffer.from(e.rawData.buffer,e.rawData.byteOffset+a*d,d).copy(neu,b*d));
e.rawData=neu;e.dims=[keep.length,d];
fs.mkdirSync("klein",{recursive:true});fs.writeFileSync("klein/modell.onnx",M.encode(m).finish());
tj.model.vocab=keep.map(i=>V[i]);tj.added_tokens.forEach(a=>{a.id=keep.indexOf(a.id)});
fs.writeFileSync("klein/tokenizer.json",JSON.stringify(tj));fs.copyFileSync("modell/tokenizer_config.json","klein/tokenizer_config.json");
fs.writeFileSync("klein/abb.json",JSON.stringify(keep));
