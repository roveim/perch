let activePromise = null;

export function confirmAction({ message, confirmLabel, cancelLabel, danger = false }) {
  if (activePromise) return Promise.resolve(false);
  const run = new Promise(resolve => {
    const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dlg = document.createElement('dialog');
    dlg.className = 'perch-confirm';
    const body = document.createElement('p');
    body.className = 'perch-confirm-msg';
    body.textContent = message;
    const actions = document.createElement('div');
    actions.className = 'perch-confirm-actions';
    const no = document.createElement('button');
    no.type = 'button';
    no.className = 'perch-confirm-cancel';
    no.textContent = cancelLabel;
    const yes = document.createElement('button');
    yes.type = 'button';
    yes.className = danger ? 'perch-confirm-danger' : 'perch-confirm-ok';
    yes.textContent = confirmLabel;
    actions.append(no, yes);
    dlg.append(body, actions);

    let settled = false;
    const finish = ok => {
      if (settled) return;
      settled = true;
      if (dlg.open) dlg.close();
      dlg.remove();
      activePromise = null;
      if (prevFocus?.isConnected) prevFocus.focus({ preventScroll: true });
      resolve(ok);
    };

    no.onclick = () => finish(false);
    yes.onclick = () => finish(true);
    dlg.addEventListener('cancel', e => { e.preventDefault(); finish(false); });
    dlg.addEventListener('click', e => { if (e.target === dlg) finish(false); });

    document.body.append(dlg);
    dlg.showModal();
    (danger ? no : yes).focus();
  });
  activePromise = run;
  return run;
}
