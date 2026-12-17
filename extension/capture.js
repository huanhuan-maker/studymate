/* Crop the user-selected part of a screenshot using viewport coordinates. */
globalThis.studySelectScreenshot=async(root,data)=>{
 const image=new Image();image.src=data;await image.decode();
 return new Promise(resolve=>{
  const overlay=document.createElement("div");
  overlay.style.cssText="position:fixed;inset:0;z-index:2147483647;cursor:crosshair;touch-action:none";
  const backdrop=document.createElement("img");backdrop.src=data;
  backdrop.style.cssText="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;user-select:none";
  const hint=document.createElement("div");hint.textContent="拖动选择题目范围 · 双击截取全屏 · Esc 取消";
  hint.style.cssText="position:absolute;top:12px;left:50%;transform:translateX(-50%);padding:10px 18px;background:#106d68;color:white;border-radius:10px;font:14px system-ui";
  const box=document.createElement("div");box.style.cssText="position:absolute;border:2px solid #15a58e;background:#15a58e22;pointer-events:none";
  overlay.append(backdrop,hint,box);root.append(overlay);
  let start=null,end=null;
  const finish=value=>{overlay.remove();document.removeEventListener("keydown",key,true);resolve(value)};
  const key=e=>{if(e.key==="Escape"){e.preventDefault();finish(null)}};
  document.addEventListener("keydown",key,true);
  overlay.onpointerdown=e=>{start={x:e.clientX,y:e.clientY};end=start;overlay.setPointerCapture(e.pointerId);e.preventDefault()};
  overlay.onpointermove=e=>{
   if(!start)return;end={x:e.clientX,y:e.clientY};
   Object.assign(box.style,{left:Math.min(start.x,end.x)+"px",top:Math.min(start.y,end.y)+"px",width:Math.abs(end.x-start.x)+"px",height:Math.abs(end.y-start.y)+"px"});
  };
  overlay.onpointerup=e=>{
   if(!start||!end)return;
   const x=Math.max(0,Math.min(start.x,end.x)),y=Math.max(0,Math.min(start.y,end.y));
   const w=Math.min(innerWidth-x,Math.abs(end.x-start.x)),h=Math.min(innerHeight-y,Math.abs(end.y-start.y));
   start=null;if(w<8||h<8)return;
   const canvas=document.createElement("canvas"),scale=image.naturalWidth/innerWidth;
   canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
   canvas.getContext("2d").drawImage(image,x*scale,y*scale,w*scale,h*scale,0,0,canvas.width,canvas.height);
   finish(canvas.toDataURL("image/png"));
  };
  overlay.ondblclick=()=>finish(data);
 });
};
