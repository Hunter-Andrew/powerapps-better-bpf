export const styles = `
.ach-bpf{box-sizing:border-box;position:relative;height:100%;overflow:auto;padding:14px 16px;background:#fff;color:#1f2328;font:14px "Segoe UI",system-ui,sans-serif}
.ach-bpf *{box-sizing:border-box}
.ach-bpf h2{margin:0;font-size:16px;font-weight:600}
.ach-bpf-summary{color:#555b63;margin:4px 0 10px}
.ach-bpf ol{list-style:none;margin:0;padding:0}
.ach-bpf-stage{border-left:3px solid #c4c9d0;padding:0 0 6px 8px}
.ach-bpf-stage.past,.ach-bpf-stage.current{border-color:#0f5c9c}
.ach-bpf-head{width:100%;min-height:44px;display:flex;align-items:center;gap:10px;background:none;border:0;padding:0;text-align:left;font:inherit;color:inherit;cursor:pointer}
.ach-bpf-mark{width:28px;height:28px;flex-shrink:0;border-radius:50%;border:2px solid #c4c9d0;background:#fff;display:flex;align-items:center;justify-content:center;font-weight:600}
.past .ach-bpf-mark,.current .ach-bpf-mark{border-color:#0f5c9c}
.ach-bpf-mark.done{background:#0f5c9c;color:#fff}
.ach-bpf-name{flex:1;overflow-wrap:anywhere}
.current .ach-bpf-name{font-weight:700}
.ach-bpf-note{color:#555b63;font-size:12px}
.ach-bpf-body{background:#f6f7f9;border-radius:4px;padding:10px;display:flex;flex-direction:column;gap:8px}
.ach-bpf-field{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ach-bpf-label{width:108px;flex-shrink:0;font-size:13px;overflow-wrap:anywhere}
.ach-bpf-star{color:#b10e1c}
.ach-bpf-input{flex:1;min-width:0;height:44px;border:1px solid #858b94;border-radius:4px;padding:0 8px;font:inherit;color:inherit;background:#fff;text-align:left}
textarea.ach-bpf-input{height:88px;padding:8px;resize:vertical}
.ach-bpf-input:disabled{background:#eceef1;color:#555b63}
.ach-bpf-input.bad{border-color:#b10e1c;box-shadow:0 0 0 1px #b10e1c}
.ach-bpf-lookup{flex:1;min-width:0;display:flex;gap:4px}
.ach-bpf-lookup .ach-bpf-input{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer}
.ach-bpf-error{width:100%;color:#b10e1c;font-size:13px;overflow-wrap:anywhere}
.ach-bpf-problems{border:1px solid #b10e1c;border-radius:4px;color:#b10e1c;padding:8px 10px;margin:0 0 10px;font-size:13px;overflow-wrap:anywhere}
.ach-bpf-problems p{margin:0}.ach-bpf-problems p+p{margin-top:6px}
.ach-bpf-actions{display:flex;gap:8px}
.ach-bpf-button{min-height:44px;padding:0 14px;border:1px solid #0f5c9c;border-radius:4px;background:#fff;color:#0f5c9c;font:inherit;font-weight:600;cursor:pointer}
.ach-bpf-button.primary{flex:1;background:#0f5c9c;color:#fff}
.ach-bpf-button.square{width:44px;padding:0;flex-shrink:0}
.ach-bpf-button:disabled{opacity:.6;cursor:default}
.ach-bpf button:focus-visible,.ach-bpf-input:focus-visible{outline:2px solid #0f5c9c;outline-offset:2px}
.ach-bpf-panel{position:relative;height:100%}
.ach-bpf-handle{position:absolute;inset:0 auto 0 0;width:8px;cursor:col-resize;touch-action:none}
.ach-bpf-handle:hover,.ach-bpf-handle:active,.ach-bpf-handle:focus-visible{background:#0f5c9c55;outline:0}
.ach-bpf-dialog{width:calc(100% - 32px);max-width:340px;border:1px solid #c4c9d0;border-radius:6px;padding:16px;color:inherit;box-shadow:0 8px 24px #0004}
.ach-bpf-dialog::backdrop{background:#0006}
.ach-bpf-dialog h3{margin:0 0 12px;font-size:16px;font-weight:600}
.ach-bpf-dialog label{display:block;margin-bottom:4px;font-size:13px}
.ach-bpf-dialog .ach-bpf-input{width:100%;margin-bottom:16px}
.ach-bpf.narrow{padding:8px 3px;scrollbar-width:none}
.ach-bpf.narrow h2,.ach-bpf.narrow .ach-bpf-summary,.ach-bpf.narrow .ach-bpf-name,.ach-bpf.narrow .ach-bpf-note{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.ach-bpf.narrow .ach-bpf-stage{padding-left:5px}
.ach-bpf.narrow .ach-bpf-problems{padding:4px 0;text-align:center;font-size:0}
.ach-bpf.narrow .ach-bpf-problems::before{content:"!";font-size:18px;font-weight:700}
.ach-bpf-debug{margin-top:16px;color:#555b63;font:12px Consolas,monospace;overflow-wrap:anywhere}
`;
