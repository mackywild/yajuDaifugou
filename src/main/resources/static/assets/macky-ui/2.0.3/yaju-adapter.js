// Yaju Daifugou adapter — pinned Macky UI 2.0.3; no game-state ownership.
import {buttonClass,createButton,createBadge,createMenu,createProgress,createGrid,createUI} from "./index.js";
const variants={gold:"primary",dark:"secondary",red:"danger",green:"secondary"};
const variantFor=button=>button.classList.contains("tap")?"primary":button.classList.contains("floor-tile")?"secondary":Object.keys(variants).find(v=>button.classList.contains(v))?variants[Object.keys(variants).find(v=>button.classList.contains(v))]:"secondary";
export function decorateButton(button){
  for(const name of [...button.classList])if(name==="mky-btn"||name.startsWith("mky-btn--"))button.classList.remove(name);
  button.classList.add(...buttonClass(variantFor(button),button.classList.contains("tap")?"lg":"md").split(" "));
  return button;
}
export function createYajuUI(root){
  const service=createUI(root,{theme:"yaju"});
  let lastToast=null,resultGrid=null;
  // Keep the same DOM nodes, IDs, inline handlers, input state and nested badge IDs.
  root.querySelectorAll("button.btn,button.tap,button.floor-tile").forEach(decorateButton);
  root.querySelectorAll("input:not([type=checkbox]),select").forEach(input=>input.classList.add("mky-input","yaju-existing-input"));
  return {
    decorateButton,
    button(label,variant,onClick){
      const b=createButton({label,variant:variants[variant]||"secondary",onClick});
      b.classList.add("btn",variant);return b;
    },
    menu(labels,activeId,onSelect){
      const items=Object.entries(labels).map(([id,label])=>({id,label}));
      const nav=createMenu({items,activeId,label:"コレクションカテゴリ",onSelect});
      nav.classList.add("yaju-category-menu");
      nav.querySelectorAll("button").forEach((b,i)=>{b.classList.add("btn",items[i].id===activeId?"gold":"dark");});
      return nav;
    },
    badge(label){return createBadge({label,type:"info"});},
    progress(placeholder,value,max,label){
      if(!placeholder)return;
      const p=createProgress({value,max,label});
      p.element.classList.add("yaju-progress");
      if(placeholder.style.marginTop)p.element.style.marginTop=placeholder.style.marginTop;
      placeholder.replaceWith(p.element);
    },
    toast(message,error){
      // Preserve old single-notification replacement behavior and lifetime.
      lastToast?.close();lastToast=service.toast(message,{type:error?"danger":"info",duration:3200});
    },
    confirm(message){return service.confirm(message,{title:"ゲームデータの引継ぎ",okLabel:"引き継ぐ",cancelLabel:"引き継がない"});},
    results(container,ranking){
      resultGrid?.destroy();
      const rows=ranking.map(p=>({rank:p.rank||"-",name:p.playerName,status:(p.self?"YOU":p.cpu?"CPU":"PLAYER")+(p.rank===1?"  ♛":"")}));
      resultGrid=createGrid({rows,columns:[{key:"rank",label:"順位",sortable:false,format:r=>"#"+r},{key:"name",label:"プレイヤー",sortable:false},{key:"status",label:"区分",sortable:false}],pageSize:Math.max(1,rows.length),searchable:false,label:"対戦結果"});
      resultGrid.element.classList.add("yaju-result-grid");
      if(rows.length<=200)resultGrid.element.classList.add("yaju-result-single-page");
      container.replaceChildren(resultGrid.element);
      if(ranking[0]?.rank===1)resultGrid.element.querySelector("tbody tr")?.classList.add("yaju-result-first");
    },
    destroy(){lastToast?.close();resultGrid?.destroy();service.destroy();}
  };
}
