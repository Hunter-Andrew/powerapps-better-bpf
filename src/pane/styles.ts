export const styles = `
.ach-pp{box-sizing:border-box;height:100%;overflow:auto;padding:14px 16px;background:#fff;color:#1f2328;font:14px "Segoe UI",system-ui,sans-serif}
.ach-pp *{box-sizing:border-box}
.ach-pp h2{margin:0;font-size:16px;font-weight:600}
.ach-pp-summary{color:#555b63;margin:4px 0 10px}
.ach-pp ol{list-style:none;margin:0;padding:0}
.ach-pp-stage{border-left:3px solid #c4c9d0;padding:0 0 6px 8px}
.ach-pp-stage.past,.ach-pp-stage.current{border-color:#0f5c9c}
.ach-pp-head{width:100%;min-height:44px;display:flex;align-items:center;gap:10px;background:none;border:0;padding:0;text-align:left;font:inherit;color:inherit;cursor:pointer}
.ach-pp-mark{width:28px;height:28px;flex-shrink:0;border-radius:50%;border:2px solid #c4c9d0;background:#fff;display:flex;align-items:center;justify-content:center;font-weight:600}
.past .ach-pp-mark,.current .ach-pp-mark{border-color:#0f5c9c}
.ach-pp-mark.done{background:#0f5c9c;color:#fff}
.ach-pp-name{flex:1;overflow-wrap:anywhere}
.current .ach-pp-name{font-weight:700}
.ach-pp-note{color:#555b63;font-size:12px}
.ach-pp-body{background:#f6f7f9;border-radius:4px;padding:10px;display:flex;flex-direction:column;gap:8px}
.ach-pp-field{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ach-pp-label{width:108px;flex-shrink:0;font-size:13px;overflow-wrap:anywhere}
.ach-pp-star{color:#b10e1c}
.ach-pp-input{flex:1;min-width:0;height:44px;border:1px solid #858b94;border-radius:4px;padding:0 8px;font:inherit;color:inherit;background:#fff;text-align:left}
textarea.ach-pp-input{height:88px;padding:8px;resize:vertical}
.ach-pp-input:disabled{background:#eceef1;color:#555b63}
.ach-pp-input.bad{border-color:#b10e1c;box-shadow:0 0 0 1px #b10e1c}
.ach-pp-lookup{flex:1;min-width:0;display:flex;gap:4px}
.ach-pp-lookup .ach-pp-input{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer}
.ach-pp-error{width:100%;color:#b10e1c;font-size:13px;overflow-wrap:anywhere}
.ach-pp-problems{border:1px solid #b10e1c;border-radius:4px;color:#b10e1c;padding:8px 10px;margin:0 0 10px;font-size:13px;overflow-wrap:anywhere}
.ach-pp-problems p{margin:0}.ach-pp-problems p+p{margin-top:6px}
.ach-pp-actions{display:flex;gap:8px}
.ach-pp-button{min-height:44px;padding:0 14px;border:1px solid #0f5c9c;border-radius:4px;background:#fff;color:#0f5c9c;font:inherit;font-weight:600;cursor:pointer}
.ach-pp-button.primary{flex:1;background:#0f5c9c;color:#fff}
.ach-pp-button.square{width:44px;padding:0;flex-shrink:0}
.ach-pp-button:disabled{opacity:.6;cursor:default}
.ach-pp button:focus-visible,.ach-pp-input:focus-visible{outline:2px solid #0f5c9c;outline-offset:2px}
.ach-pp-debug{margin-top:16px;color:#555b63;font:12px Consolas,monospace;overflow-wrap:anywhere}
`;
