import { useEffect, useId, useRef } from 'react';

function isTabbable(control, dialog) {
  if (control.tabIndex < 0 || control.matches(':disabled, input[type="hidden"]')
    || control.closest('[hidden], [inert]')) {
    return false;
  }

  const { visibility } = window.getComputedStyle(control);
  if (visibility === 'hidden' || visibility === 'collapse') {
    return false;
  }
  for (let element = control; element !== dialog; element = element.parentElement) {
    if (window.getComputedStyle(element).display === 'none') {
      return false;
    }
  }
  return true;
}

export default function DecisionDialog({
  open, title, children, confirmLabel, onConfirm, onGoBack, returnFocusRef,
}) {
  const titleId = useId();
  const bodyId = useId();
  const dialogRef = useRef(null);
  const backRef = useRef(null);

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    const dialog = dialogRef.current;
    const preferred = returnFocusRef?.current ?? document.activeElement;
    dialog.showModal();
    backRef.current.focus();

    return () => {
      dialog.close();
      if (preferred?.isConnected && !preferred.matches(':disabled, [hidden], [inert]')) {
        preferred.focus();
      }
      if (document.activeElement !== preferred || preferred === document.body) {
        document.getElementById('workspace-heading')?.focus();
      }
    };
  }, [open, returnFocusRef]);

  function handleCancel(event) {
    event.preventDefault();
    onGoBack();
  }

  function handleTab(event) {
    if (event.key !== 'Tab') {
      return;
    }
    const dialog = event.currentTarget;
    const controls = Array.from(dialog.querySelectorAll(
      'a[href], button, input, select, textarea, [tabindex]',
    )).filter((control) => isTabbable(control, dialog));
    const first = controls[0];
    const last = controls.at(-1);
    const target = event.shiftKey ? last : first;
    const active = document.activeElement;
    if (target && (!controls.includes(active) || active === (event.shiftKey ? first : last))) {
      event.preventDefault();
      target.focus();
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="decision-dialog"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      onCancel={handleCancel}
      onKeyDown={handleTab}
    >
      <h2 id={titleId}>{title}</h2>
      <div id={bodyId}>{children}</div>
      <div className="dialog-actions">
        <button ref={backRef} type="button" onClick={onGoBack}>Go back</button>
        <button className="primary" type="button" onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </dialog>
  );
}
