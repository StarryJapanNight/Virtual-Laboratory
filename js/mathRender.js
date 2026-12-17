export function renderMathEl(el, tex, fallbackText = '') {
  if (!el) return;
  if (el.dataset.renderedTex === tex) return;
  el.dataset.renderedTex = tex;
  if (window.katex && typeof window.katex.render === 'function') {
    window.katex.render(tex, el, { throwOnError: false, displayMode: false });
  } else {
    el.textContent = fallbackText || tex;
  }
}

export function renderFormulaLine(el, tex, note = '', fallbackText = '') {
  if (!el) return;
  const sig = `${tex}||${note}`;
  if (el.dataset.renderedLine === sig) return;
  el.dataset.renderedLine = sig;

  el.textContent = '';
  if (tex) {
    const mathSpan = document.createElement('span');
    mathSpan.className = 'katex-math-part';
    el.appendChild(mathSpan);
    renderMathEl(mathSpan, tex, fallbackText);
  }
  if (note) {
    const noteSpan = document.createElement('span');
    noteSpan.className = tex ? 'katex-note' : '';
    noteSpan.textContent = note;
    el.appendChild(noteSpan);
  }
}

export function renderStaticMathElements(root = document) {
  root.querySelectorAll('[data-tex]').forEach((el) => {
    renderMathEl(el, el.dataset.tex, el.textContent);
  });
}
