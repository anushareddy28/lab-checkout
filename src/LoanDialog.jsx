import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { returnConditions } from '../server/loans.js';

const inputs = [
  { name: 'asset', label: 'Equipment name', maxLength: 80, placeholder: 'Canon EOS R50' },
  { name: 'tag', label: 'Asset tag', maxLength: 24, pattern: '[A-Za-z0-9][A-Za-z0-9_\\-]*', placeholder: 'CAM-04' },
  { name: 'borrower', label: 'Borrower', maxLength: 80, placeholder: 'Full name' },
  { name: 'due', label: 'Due date', type: 'date' },
];

export function LoanDialog({ day, onClose, onSave, loan, kind }) {
  const ref = useRef(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const noteIssue = error?.fields?.note;
  const isDueChange = kind === 'due';
  const title = isDueChange ? 'Change due date' : loan ? 'Record return' : 'New checkout';

  useEffect(() => { ref.current.showModal(); }, []);

  useEffect(() => {
    if (!error || pending) return;
    ref.current.querySelector('[aria-invalid="true"]')?.focus();
  }, [error, pending]);

  async function submit(event) {
    event.preventDefault();
    if (pending) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setPending(true);
    setError(null);
    try {
      await onSave(values);
      onClose();
    } catch (failure) {
      setError(failure);
    } finally {
      setPending(false);
    }
  }

  return (
    <dialog ref={ref} aria-labelledby="dialog-title" onCancel={event => {
      event.preventDefault();
      if (!pending) onClose();
    }}>
      <div className="dialog-header">
        <h2 id="dialog-title">{title}</h2>
        <button type="button" className="icon-button" aria-label="Close" onClick={onClose} disabled={pending}><X size={20} /></button>
      </div>
      <form onSubmit={submit} aria-busy={pending}>
        {isDueChange ? <div className="form-grid">
          <p className="full">Update the due date for <strong>{loan.asset}</strong> ({loan.tag}).</p>
          <label className="full">Due date
            <input name="due" type="date" min={day} defaultValue={loan.due < day ? day : loan.due}
              required disabled={pending} aria-invalid={Boolean(error?.fields?.due)}
              aria-describedby={error?.fields?.due ? 'due-error' : undefined} />
            {error?.fields?.due && <span id="due-error" className="field-error">{error.fields.due}</span>}
          </label>
        </div> : loan ? <div className="form-grid">
          <p className="full">Record the return of <strong>{loan.asset}</strong> ({loan.tag}) from {loan.borrower}.</p>
          <label className="full">Return condition
            <select name="returnCondition" required disabled={pending} defaultValue="" aria-invalid={Boolean(error?.fields?.returnCondition)}>
              <option value="" disabled>Select condition</option>
              {Object.entries(returnConditions).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
            </select>
            {error?.fields?.returnCondition && <span className="field-error">{error.fields.returnCondition}</span>}
          </label>
          <label className="full">Return notes <span className="quiet">(optional)</span>
            <textarea name="returnNote" rows={3} maxLength={500} disabled={pending} placeholder="Condition, missing parts or follow-up needed"
              aria-invalid={Boolean(error?.fields?.returnNote)} />
            {error?.fields?.returnNote && <span className="field-error">{error.fields.returnNote}</span>}
          </label>
        </div> :
          <div className="form-grid">
            {inputs.map(({ name, label, ...props }) => {
              const issue = error?.fields?.[name];
              return <label key={name}>{label}
                <input name={name} disabled={pending} required {...props} min={name === 'due' ? day : undefined}
                  aria-invalid={Boolean(issue)} aria-describedby={issue ? `${name}-error` : undefined} />
                {issue && <span id={`${name}-error`} className="field-error">{issue}</span>}
              </label>;
            })}
            <label className="full">Notes <span className="quiet">(optional)</span>
              <textarea name="note" rows={3} maxLength={500} disabled={pending} placeholder="Accessories or checkout condition"
                aria-invalid={Boolean(noteIssue)} aria-describedby={noteIssue ? 'note-error' : undefined} />
              {noteIssue && <span id="note-error" className="field-error">{noteIssue}</span>}
            </label>
          </div>}
        {error && <p className="field-error" role="alert">{error.message}</p>}
        <div className="dialog-actions">
          <button type="button" className="button secondary" onClick={onClose} disabled={pending}>Cancel</button>
          <button className="button primary" disabled={pending}>{pending ? 'Saving…' : isDueChange ? 'Save due date' : loan ? 'Confirm return' : 'Create checkout'}</button>
        </div>
      </form>
    </dialog>
  );
}
