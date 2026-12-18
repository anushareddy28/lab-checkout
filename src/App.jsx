import { useEffect, useRef, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Box, CalendarClock, CalendarDays, Check, CircleAlert, Download, List, Plus, RefreshCw, Search, X } from 'lucide-react';

import { LoanDialog } from './LoanDialog.jsx';
import { downloadCheckouts } from './export.js';
import { returnConditions } from '../server/loans.js';

const statuses = {
  out: { label: 'On loan', icon: ArrowUpRight },
  overdue: { label: 'Overdue', icon: CalendarClock },
  returned: { label: 'Returned', icon: Check },
};
const tabs = [['all', 'All checkouts'], ['active', 'Active'], ['due-today', 'Due today'], ['overdue', 'Overdue'], ['returned', 'Returned']];
const dateFormat = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const formatDate = value => dateFormat.format(new Date(value));
const timestampFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
const formatTimestamp = value => value ? `${timestampFormat.format(new Date(value))} UTC` : 'Not recorded';
const dayDifference = (due, day) => Math.round((Date.parse(due) - Date.parse(day)) / 86400000);
function dueHint(due, day) {
  const days = dayDifference(due, day);
  if (days === 0) return 'Due today';
  if (days < 0) return `${Math.abs(days)} day${days === -1 ? '' : 's'} overdue`;
  return `In ${days} day${days === 1 ? '' : 's'}`;
}

export function App({ service, demo = false }) {
  const [data, setData] = useState(null);
  const [failure, setFailure] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('recent');
  const [dialog, setDialog] = useState(null);
  const [notice, setNotice] = useState('');
  const registerHeading = useRef(null);
  const searchInput = useRef(null);
  const dialogTrigger = useRef(null);
  const requestPending = useRef(false);

  async function load() {
    if (requestPending.current) return;
    requestPending.current = true;
    setLoading(true);
    setFailure(null);
    try {
      setData(await service.getLoans());
    } catch (error) {
      setFailure(error.message);
    } finally {
      requestPending.current = false;
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  // Refresh overdue and due-today counts if the register remains open overnight.
  useEffect(() => {
    if (!data || dialog || loading || failure) return;
    function refreshIfDayChanged() {
      if (!document.hidden && new Date().toISOString().slice(0, 10) > data.day) void load();
    }
    const timer = setInterval(refreshIfDayChanged, 60000);
    document.addEventListener('visibilitychange', refreshIfDayChanged);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshIfDayChanged);
    };
  }, [data, dialog, loading, failure]);

  function openDialog(loan, trigger, kind = loan === 'create' ? 'create' : 'return') {
    dialogTrigger.current = trigger;
    setDialog({ kind, loan: kind === 'create' ? null : loan });
  }

  function closeDialog() {
    setDialog(null);
    requestAnimationFrame(() => {
      const trigger = dialogTrigger.current;
      if (trigger?.isConnected) trigger.focus();
      else registerHeading.current?.focus();
    });
  }

  async function save(values) {
    const created = dialog.kind === 'create';
    const updatedDue = dialog.kind === 'due';
    const saved = created ? await service.createLoan(values)
      : updatedDue ? await service.changeDueDate(dialog.loan.id, values.due, dialog.loan.due)
        : await service.returnLoan(dialog.loan.id, values);
    setData(current => ({
      ...current,
      loans: created
        ? [saved, ...current.loans]
        : current.loans.map(loan => loan.id === saved.id ? saved : loan),
    }));
    if (created) {
      setQuery('');
      setFilter('all');
    }
    setNotice(created ? `${saved.asset} checked out.` : updatedDue ? `${saved.asset} due date updated.` : `${saved.asset} marked returned.`);
    await load();
  }

  const loans = data?.loans ?? [];
  const overdue = loans.filter(loan => loan.status === 'overdue').length;
  const returned = loans.filter(loan => loan.status === 'returned').length;
  const active = loans.length - returned;
  const dueToday = loans.filter(loan => loan.status === 'out' && loan.due === data?.day).length;
  function selectSummary(value) {
    setFilter(value);
    setQuery('');
    registerHeading.current?.focus();
  }
  const term = query.trim().toLowerCase();
  const visible = loans.filter(loan => {
    const matchesFilter = filter === 'all'
      || (filter === 'active' && loan.status !== 'returned')
      || (filter === 'due-today' && loan.status === 'out' && loan.due === data.day)
      || loan.status === filter;
    const matchesSearch = !term || [loan.asset, loan.tag, loan.borrower, loan.note ?? '', loan.returnNote ?? ''].some(value => value.toLowerCase().includes(term));
    return matchesFilter && matchesSearch;
  });
  if (sort === 'due') visible.sort((a, b) => a.due.localeCompare(b.due));
  if (sort === 'equipment') visible.sort((a, b) => a.asset.localeCompare(b.asset, undefined, { sensitivity: 'base' }));

  return (
    <>
      <header className="masthead">
        <div className="shell top">
          <div className="brand"><span className="brand-icon"><Box size={25} strokeWidth={1.7} /></span><div>Lab Checkout<span>Equipment register</span></div></div>
          <div className="header-context">
            {demo && <span className="demo-label">Demo · browser storage</span>}
            {data && !failure && <span className="date"><CalendarDays size={16} />{formatDate(data.day)} <span>UTC</span></span>}
          </div>
        </div>
      </header>
      <main className="shell">
        <div className="intro">
          <div><h1>Equipment loans</h1><p>Track borrowed equipment, upcoming returns and condition history.</p></div>
          <button className="button primary" disabled={!data || failure || loading}
            onClick={event => openDialog('create', event.currentTarget)}><Plus size={18} /> New checkout</button>
        </div>
        {data && !failure && <section className="stats" aria-label="Loan summary">
          <Summary icon={ArrowUpRight} title="On loan" count={active} tone="active" value="active" selected={filter === 'active'} onSelect={selectSummary} />
          <Summary icon={CalendarDays} title="Due today" count={dueToday} tone="today" value="due-today" selected={filter === 'due-today'} onSelect={selectSummary} />
          <Summary icon={CalendarClock} title="Overdue" count={overdue} tone="late" value="overdue" selected={filter === 'overdue'} onSelect={selectSummary} />
          <Summary icon={Check} title="Recent returns" count={returned} tone="done" value="returned" selected={filter === 'returned'} onSelect={selectSummary} />
        </section>}
        <section className="register" aria-label="Checkout register">
          <div className="register-title">
            <div className="section-icon"><List size={19} /></div><div className="register-heading"><h2 ref={registerHeading} tabIndex={-1}>Checkout register</h2>{data && !failure && <span>{visible.length} matching records</span>}</div>
            <button className="button secondary refresh-button" disabled={loading || Boolean(dialog)} onClick={load}>
              <RefreshCw size={15} /> Refresh
            </button>
          </div>
          <div className="toolbar">
            <nav className="filters" aria-label="Filter checkouts">
              {tabs.map(([value, label]) => <button key={value} aria-pressed={filter === value}
                onClick={() => setFilter(value)}>{label}</button>)}
            </nav>
            <div className="toolbar-controls">
              <div className="search"><Search size={17} aria-hidden="true" />
                <input ref={searchInput} type="search" aria-label="Search equipment, asset tag, borrower or notes"
                  placeholder="Search checkouts" value={query} onChange={event => setQuery(event.target.value)} />
                {query && <button className="clear-search" aria-label="Clear search" onClick={() => {
                  setQuery('');
                  searchInput.current?.focus();
                }}><X size={15} /></button>}
              </div>
              <label className="sort-control"><span className="sr-only">Sort checkouts</span>
                <select value={sort} onChange={event => setSort(event.target.value)}>
                  <option value="recent">Newest first</option>
                  <option value="due">Due date</option>
                  <option value="equipment">Equipment name</option>
                </select>
              </label>
            </div>
          </div>
          {returned >= 200 && !loading && !failure && <p className="history-limit">All active loans and the latest 200 returned loans are available in this register.</p>}
          {loading ? <p className="empty" role="status">Loading checkouts…</p> : failure ?
            <div className="empty"><CircleAlert size={24} /><p role="alert">{failure}</p><button className="button secondary" onClick={load}>Try again</button></div> :
            visible.length ? <>
              <div className="table-scroll">
                <table role="table" aria-label="Equipment checkouts">
                  <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">Equipment</th><th role="columnheader" scope="col">Borrower</th><th role="columnheader" scope="col">Due date</th><th role="columnheader" scope="col">Status</th><th role="columnheader" scope="col"><span className="sr-only">Action</span></th></tr></thead>
                  <tbody role="rowgroup">{visible.map(loan => <LoanRow key={loan.id} loan={loan} day={data.day} onReturn={openDialog} />)}</tbody>
                </table>
              </div>
              <div className="table-footer">
                <span>Showing {visible.length} of {loans.length} {loans.length === 1 ? 'checkout' : 'checkouts'}</span>
                <button className="button secondary export-button" onClick={() => downloadCheckouts(visible, data.day)}>
                  <Download size={15} /> Export CSV
                </button>
              </div>
            </> : <div className="empty"><Box size={26} /><p>{loans.length ? 'No checkouts match these filters.' : 'No checkouts yet.'}</p>
              {loans.length ? <button className="button secondary" onClick={() => { setFilter('all'); setQuery(''); }}>Clear filters</button>
                : <button className="button secondary" onClick={event => openDialog('create', event.currentTarget)}>Create a checkout</button>}
            </div>}
        </section>
        <p className="notice" role="status">{notice}</p>
      </main>
      {dialog && <LoanDialog day={data.day} loan={dialog.loan} kind={dialog.kind} onClose={closeDialog} onSave={save} />}
    </>
  );
}

function Summary({ icon: Icon, title, count, tone, value, selected, onSelect }) {
  return <button className={`summary ${tone}`} aria-label={`Filter ${title.toLowerCase()} (${count})`} aria-pressed={selected}
    onClick={() => onSelect(value)}><div><span>{title}</span><strong>{count}</strong></div><span className="summary-icon"><Icon size={21} /></span></button>;
}

function LoanRow({ loan, day, onReturn }) {
  const { label, icon: Icon } = statuses[loan.status];
  const equipmentId = `asset-${loan.id}`;
  return <tr role="row">
    <td role="cell" className="equipment"><div id={equipmentId}><strong>{loan.asset}</strong><span className="asset-tag">{loan.tag}</span></div>
      <details className="loan-details"><summary>Loan details</summary>
        <dl><dt>Checked out</dt><dd>{formatTimestamp(loan.createdAt)}</dd>
          {loan.returnedAt && <><dt>Returned on</dt><dd>{formatTimestamp(loan.returnedAt)}</dd></>}
          {loan.note && <><dt>Checkout notes</dt><dd>{loan.note}</dd></>}
          {loan.returnCondition && <><dt>Return condition</dt><dd>{returnConditions[loan.returnCondition]}</dd></>}
          {loan.returnNote && <><dt>Return notes</dt><dd>{loan.returnNote}</dd></>}
        </dl>
      </details></td>
    <td role="cell" className="borrower"><span className="mobile-label" aria-hidden="true">Borrower</span>{loan.borrower}</td>
    <td role="cell" className={`due ${loan.status === 'overdue' ? 'due-late' : ''}`}><span className="mobile-label" aria-hidden="true">Due date</span>{formatDate(loan.due)}{loan.status !== 'returned' && <span className="due-hint">{dueHint(loan.due, day)}</span>}</td>
    <td role="cell" className="loan-status"><span className={`status ${loan.status}`}><Icon size={14} />{label}</span></td>
    <td role="cell" className="action">{loan.status === 'returned' ? <div className="returned-detail"><span className="return-date">{formatDate(loan.returnedAt)}</span>
        {loan.returnCondition && <span className={`condition ${loan.returnCondition === 'good' ? 'good' : 'attention'}`}>{returnConditions[loan.returnCondition]}</span>}</div>
      : <div className="row-actions"><button className="return-button due-button" aria-describedby={equipmentId} onClick={event => onReturn(loan, event.currentTarget, 'due')}>
          Change due date
        </button><button className="return-button record-return" aria-describedby={equipmentId} onClick={event => onReturn(loan, event.currentTarget)}><ArrowDownLeft size={16} /> Return</button></div>}</td>
  </tr>;
}
