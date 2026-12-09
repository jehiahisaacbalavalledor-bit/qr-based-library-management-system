(function() {
  'use strict';
  const SESSION_ADMIN_KEY = 'cvsu_library_current_admin';
  const STORAGE_BOOKS_KEY = 'cvsu_library_catalog_books';
  let cachedStaffList = [];
  let activeQrModalContext = null;

  function openAccountQrPassModal(kind, record, opts = {}) {
    const modal = document.getElementById('accountQrPassModal');
    const titleEl = document.getElementById('accountQrModalTitle');
    const badgeEl = document.getElementById('accountQrBadgeType');
    const boxEl = document.getElementById('accountQrCanvasBox');
    const idEl = document.getElementById('accountQrModalId');
    const nameEl = document.getElementById('accountQrModalName');
    const metaEl = document.getElementById('accountQrModalMeta');
    const warnEl = document.getElementById('accountQrStatusNote');
    const regenBtn = document.getElementById('regenAccountQrBtn');
    const qrPassUtils = window.CvsuQrPassUtils;
    if (!modal || !boxEl || !record) return;

    const isStaff = kind === 'staff';
    const primaryId = isStaff
      ? (record.employeeId || record.employee_id || '')
      : (record.studentNumber || record.student_number || '');
    const fullName = record.fullName || record.full_name || '';
    const subMeta = isStaff
      ? (record.role || 'Circulation Desk Officer')
      : `${record.course || 'BS Information Technology'} • ${record.yearLevel || record.year_level || '1st Year'}`;
    const statusVal = isStaff ? (record.status || 'active') : (record.account_status || 'active');
    const payload = qrPassUtils
      ? (isStaff ? qrPassUtils.buildStaffPayload(record) : qrPassUtils.buildStudentPayload(record))
      : {};

    activeQrModalContext = {
      kind,
      record: { ...record },
      isSelf: Boolean(opts.isSelf),
      payload,
      cardOpts: {
        headerTitle: isStaff ? 'CvSU IMUS STAFF QR PASS' : 'CvSU IMUS STUDENT QR PASS',
        subHeader: isStaff ? 'Staff & Librarian Sign-In Pass' : 'Digital Library ID & QR Sign-In Pass',
        primaryId,
        fullName,
        metaLine: subMeta,
        darkColor: isStaff ? '#0f766e' : '#065f46',
        accentColor: '#00875a'
      },
      filename: `cvsu-${isStaff ? 'staff' : 'student'}-qr-${String(primaryId).replace(/[^A-Za-z0-9_-]/g, '')}.png`
    };

    if (titleEl) titleEl.textContent = isStaff ? 'Staff Login QR Pass' : 'Student Library & Login QR Pass';
    if (badgeEl) badgeEl.textContent = isStaff ? 'STAFF QR LOGIN PASS' : 'DIGITAL STUDENT QR PASS';
    if (idEl) idEl.textContent = primaryId || '-';
    if (nameEl) nameEl.textContent = fullName || '-';
    if (metaEl) metaEl.textContent = subMeta || '-';
    if (warnEl) warnEl.classList.toggle('visible', statusVal !== 'active');
    if (regenBtn) regenBtn.style.display = isStaff ? 'inline-block' : 'none';

    if (qrPassUtils) {
      qrPassUtils.renderQrToBox(boxEl, payload, 180, activeQrModalContext.cardOpts.darkColor);
    }
    modal.classList.add('active');
  }

  function showToast(msg, type = 'info') {
    const c = document.getElementById('toastContainer');
    if (!c) return;
    const t = document.createElement('div');
    t.className = `toast toast-${type}`;
    t.innerHTML = `<span>${msg}</span>`;
    c.appendChild(t);
    setTimeout(() => t.remove(), 3500);
  }

  function askConfirmation(title, message, confirmLabel = 'Confirm') {
    return new Promise((resolve) => {
      const modal = document.getElementById('confirmActionModal');
      const titleEl = document.getElementById('confirmActionTitle');
      const msgEl = document.getElementById('confirmActionMessage');
      const okBtn = document.getElementById('okConfirmActionBtn');
      const cancelBtn = document.getElementById('cancelConfirmActionBtn');
      const closeBtn = document.getElementById('closeConfirmActionBtn');
      if (!modal || !okBtn) {
        resolve(false);
        return;
      }

      if (titleEl) titleEl.textContent = title || 'Confirm Action';
      if (msgEl) msgEl.textContent = message || 'Are you sure you want to continue?';
      okBtn.textContent = confirmLabel;
      modal.classList.add('active');

      const cleanup = (result) => {
        modal.classList.remove('active');
        okBtn.removeEventListener('click', onOk);
        if (cancelBtn) cancelBtn.removeEventListener('click', onCancel);
        if (closeBtn) closeBtn.removeEventListener('click', onCancel);
        modal.removeEventListener('click', onBackdrop);
        document.removeEventListener('keydown', onKeyDown);
        resolve(result);
      };

      const onOk = () => cleanup(true);
      const onCancel = () => cleanup(false);
      const onBackdrop = (e) => { if (e.target === modal) cleanup(false); };
      const onKeyDown = (e) => { if (e.key === 'Escape') cleanup(false); };

      okBtn.addEventListener('click', onOk);
      if (cancelBtn) cancelBtn.addEventListener('click', onCancel);
      if (closeBtn) closeBtn.addEventListener('click', onCancel);
      modal.addEventListener('click', onBackdrop);
      document.addEventListener('keydown', onKeyDown);
    });
  }

  const escHtml = (v) => String(v ?? '').replace(/[&<>"']/g, m => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[m]);

  function getAdmin() {
    try {
      return JSON.parse(sessionStorage.getItem(SESSION_ADMIN_KEY)) || {
        fullName: 'Prof. Maria C. Santos',
        employeeId: 'LIB-2024-001',
        role: 'Head Librarian'
      };
    } catch(e) {
      return { fullName: 'Prof. Maria C. Santos', employeeId: 'LIB-2024-001', role: 'Head Librarian' };
    }
  }

  function getBooksList() {
    const engine = window.CvsuCirculationEngine;
    if (engine && engine.getCatalog().length > 0) {
      return engine.getCatalog().map(b => ({
        id: b.book_code,
        accessionNumber: b.accession_number || 'N/A',
        classificationNumber: b.classification_number || '005.1',
        isbn: b.isbn || 'N/A',
        title: b.title,
        author: b.author,
        publisher: b.publisher || '',
        publicationYear: b.publication_year || '',
        marcTags: b.marc_tags || '',
        category: b.category,
        collectionType: b.collection_type || 'circulation',
        location: b.call_number,
        shelfLocation: b.shelf_location || '',
        totalCopies: Number(b.total_copies),
        availableCopies: Number(b.available_copies),
        isRoomUseOnly: Number(b.is_room_use_only) === 1,
        status: b.status || 'available',
        archivedAt: b.archived_at || null
      }));
    }
    try {
      return JSON.parse(localStorage.getItem(STORAGE_BOOKS_KEY)) || [];
    } catch(e) { return []; }
  }

  function applyRoleLabels(role) {
    const sidebarTitleEl = document.getElementById('adminSidebarTitle');
    if (sidebarTitleEl) {
      sidebarTitleEl.textContent = role === 'Circulation Desk Officer' ? 'CvSU Staff' : 'CvSU Admin';
    }
    const navBadgeEl = document.getElementById('navRoleBadge');
    if (navBadgeEl && role) {
      navBadgeEl.textContent = `${role} Console`;
    }
  }

  function render() {
    const admin = getAdmin();
    document.getElementById('adminStaffName').textContent = admin.fullName;
    document.getElementById('adminStaffId').textContent = `ID: ${admin.employeeId}`;
    applyRoleLabels(admin.role);

    const engine = window.CvsuCirculationEngine;
    const books = getBooksList();
    const activeLoans = engine ? engine.getLoans().filter(l => l.status === 'borrowed' || l.status === 'overdue') : [];
    const todayStr = engine ? engine.toYmd(new Date()) : new Date().toISOString().split('T')[0];
    const tmrDt = new Date(todayStr + 'T00:00:00');
    tmrDt.setDate(tmrDt.getDate() + 1);
    const tomorrowStr = engine ? engine.toYmd(tmrDt) : '';

    let overdueCount = 0;
    let dueTodayCount = 0;
    let dueSoonCount = 0;
    let totalFines = 0;

    activeLoans.forEach(l => {
      if (engine) {
        const calc = engine.calculateOverdueFine(l.dueDate, todayStr);
        if (calc.isOverdue) {
          overdueCount++;
          totalFines += calc.fineAmount;
        } else if (l.dueDate === todayStr) {
          dueTodayCount++;
          dueSoonCount++;
        } else if (l.dueDate === tomorrowStr) {
          dueSoonCount++;
        }
      }
    });

    const alertBadge = document.getElementById('adminLoanAlertBadge');
    if (alertBadge) {
      alertBadge.textContent = `${overdueCount} Overdue · ${dueSoonCount} Due Soon`;
      if (overdueCount > 0) {
        alertBadge.style.background = '#fee2e2';
        alertBadge.style.color = '#dc2626';
      } else if (dueSoonCount > 0) {
        alertBadge.style.background = '#fef3c7';
        alertBadge.style.color = '#b45309';
      } else {
        alertBadge.style.background = '#dcfce7';
        alertBadge.style.color = '#166534';
      }
    }

    if (engine) {
      const unpaidLedger = engine.getFines().filter(f => f.paymentStatus === 'unpaid');
      totalFines += unpaidLedger.reduce((s, f) => s + Number(f.fineAmount || 0), 0);
    }

    const activeCatalogBooks = books.filter(b => b.status !== 'archived');
    const srvStats = engine && typeof engine.getServerStats === 'function' ? engine.getServerStats() : null;
    const totalAvailCopies = activeCatalogBooks.reduce((s, b) => s + Number(b.availableCopies || 0), 0);
    const activeStudentsCount = Array.isArray(cachedStudents)
      ? cachedStudents.filter(s => s.account_status !== 'archived').length
      : (srvStats && typeof srvStats.total_students === 'number' ? srvStats.total_students : 0);

    document.getElementById('adminTotalCatalog').textContent = activeCatalogBooks.length;
    const availEl = document.getElementById('adminAvailableBooks');
    if (availEl) availEl.textContent = totalAvailCopies;
    document.getElementById('adminActiveLoans').textContent = activeLoans.length;
    const stuCntEl = document.getElementById('adminTotalStudents');
    if (stuCntEl) stuCntEl.textContent = activeStudentsCount;
    document.getElementById('adminOverdueCount').textContent = overdueCount;
    document.getElementById('adminFinesCollected').textContent = `₱${totalFines.toFixed(2)}`;

    // Due Today / Overdue & Offline Sync Alert Banner
    const dueBanner = document.getElementById('adminDueTodayBanner');
    const dueTitle = document.getElementById('adminDueTodayTitle');
    const dueDesc = document.getElementById('adminDueTodayDesc');
    const syncOffBtn = document.getElementById('adminSyncOfflineBtn');
    const offlinePending = engine && typeof engine.getOfflineQueue === 'function' ? engine.getOfflineQueue().length : 0;

    if (dueBanner) {
      if (dueTodayCount > 0 || overdueCount > 0 || offlinePending > 0) {
        dueBanner.style.display = 'flex';
        const msgs = [];
        if (overdueCount > 0) msgs.push(`${overdueCount} overdue book(s)`);
        if (dueTodayCount > 0) msgs.push(`${dueTodayCount} book(s) due today (${todayStr})`);
        if (dueTitle) dueTitle.textContent = msgs.length ? `Action Required: ${msgs.join(' · ')}` : 'Offline Circulation Queue Ready';
        if (dueDesc) dueDesc.textContent = msgs.length
          ? 'Follow up with borrowers below or export the Overdue Follow-Up CSV.'
          : 'Queued offline transactions can be synced directly to MySQL.';
        if (syncOffBtn) {
          if (offlinePending > 0) {
            syncOffBtn.style.display = 'inline-block';
            syncOffBtn.textContent = `Sync Offline Queue (${offlinePending})`;
          } else {
            syncOffBtn.style.display = 'none';
          }
        }
      } else {
        dueBanner.style.display = 'none';
      }
    }

    // Populate book select (exclude archived books)
    const sel = document.getElementById('circBookSelect');
    sel.innerHTML = activeCatalogBooks.map(b => {
      const roomTag = b.isRoomUseOnly ? ' [Room Use Only]' : '';
      return `<option value="${escHtml(b.id)}" ${b.availableCopies <= 0 ? 'disabled' : ''}>${escHtml(b.id)} — ${escHtml(b.title)} (${Number(b.availableCopies)} available)${roomTag}</option>`;
    }).join('');

    // Populate Category Filter options cleanly
    const catFilterEl = document.getElementById('adminBookCategoryFilter');
    if (catFilterEl) {
      const prevCat = catFilterEl.value;
      const uniqueCats = [...new Set(books.map(b => b.category).filter(Boolean))].sort();
      catFilterEl.innerHTML = '<option value="">All Categories</option>' +
        uniqueCats.map(c => `<option value="${escHtml(c)}">${escHtml(c)}</option>`).join('');
      catFilterEl.value = prevCat;
    }

    // Filter and populate loans table
    const loanFilterMode = document.getElementById('loanMonitorFilter')?.value || 'all';
    const displayLoans = activeLoans.filter(t => {
      const calc = engine ? engine.calculateOverdueFine(t.dueDate, todayStr) : { isOverdue: false };
      if (loanFilterMode === 'overdue') return calc.isOverdue;
      if (loanFilterMode === 'due_soon') return !calc.isOverdue && (t.dueDate === todayStr || t.dueDate === tomorrowStr);
      return true;
    });

    const loansTbody = document.getElementById('adminLoansTbody');
    if (displayLoans.length === 0) {
      loansTbody.innerHTML = `<tr><td colspan="8" style="text-align: center; color: #64748b; padding: 20px;">No loans matching the selected filter.</td></tr>`;
    } else {
      loansTbody.innerHTML = displayLoans.map(t => {
        const calc = engine ? engine.calculateOverdueFine(t.dueDate, todayStr) : { isOverdue: false, overdueDays: 0, skippedDays: 0, fineAmount: 0 };
        let badge = '';
        if (calc.isOverdue) {
          badge = `<span class="badge-status badge-overdue">OVERDUE (${calc.overdueDays}d chargeable, ${calc.skippedDays} skipped) ₱${calc.fineAmount.toFixed(2)}</span>`;
        } else if (t.dueDate === todayStr) {
          badge = `<span class="badge-status" style="background:#fef3c7;color:#d97706;">Due Today</span>`;
        } else if (t.dueDate === tomorrowStr) {
          badge = `<span class="badge-status" style="background:#e0f2fe;color:#0369a1;">Due Tomorrow</span>`;
        } else {
          badge = `<span class="badge-status badge-borrowed">Active</span>`;
        }

        return `
          <tr>
            <td><strong style="font-family: monospace;">${escHtml(t.ref)}</strong></td>
            <td><span style="font-family: monospace; font-weight: 700; color: #00875a;">${escHtml(t.studentNo)}</span><div style="font-size: 11px; color: #64748b;">${escHtml(t.studentName || '')}</div></td>
            <td><strong>${escHtml(t.bookTitle)}</strong><div style="font-size: 11px; color: #64748b;">${escHtml(t.bookCode || '')}</div></td>
            <td>${escHtml(t.borrowDate)}</td>
            <td><strong>${escHtml(t.dueDate)}</strong></td>
            <td style="font-size:12px;color:#475569;">${escHtml(t.librarianName || 'Library Staff')}</td>
            <td>${badge}</td>
            <td>
              <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap;">
                <select class="form-control admin-return-cond" data-ref="${escHtml(t.ref)}" style="padding:3px 6px;font-size:11.5px;width:auto;background:#fff;">
                  <option value="good">Good</option>
                  <option value="minor_wear">Minor Wear</option>
                  <option value="damaged">Damaged</option>
                  <option value="lost">Lost</option>
                </select>
                <button class="btn-tbl-sm return-btn" data-ref="${escHtml(t.ref)}">Check-In Return</button>
              </div>
            </td>
          </tr>
        `;
      }).join('');

      loansTbody.querySelectorAll('.return-btn').forEach(btn => {
        btn.addEventListener('click', async function() {
          const ref = this.getAttribute('data-ref');
          if (!engine) return;
          const condSel = loansTbody.querySelector(`.admin-return-cond[data-ref="${ref}"]`);
          const cond = condSel ? condSel.value : 'good';
          const res = await engine.returnRemote(ref, todayStr, cond);
          if (res.ok) {
            showToast(res.message, 'success');
            render();
          } else {
            showToast(res.message || 'Return failed.', 'error');
          }
        });
      });
    }

    // Populate Recent Transactions History
    const recentTbody = document.getElementById('recentTransactionsTbody');
    if (recentTbody) {
      const recentTxns = engine && typeof engine.getRecentTransactions === 'function' ? engine.getRecentTransactions() : [];
      if (recentTxns.length === 0) {
        recentTbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:#94a3b8;padding:16px;">No borrow/return history recorded yet.</td></tr>';
      } else {
        recentTbody.innerHTML = recentTxns.map(r => {
          const st = String(r.return_status || 'borrowed');
          const stColor = st === 'returned' ? '#16a34a' : (st === 'lost' || st === 'damaged' || st === 'overdue' ? '#dc2626' : '#0284c7');
          const condLabel = String(r.book_condition || 'good').replace(/_/g, ' ').toUpperCase();
          const staffText = r.return_librarian_name
            ? `${r.librarian_name || 'Staff'} / Ret: ${r.return_librarian_name}`
            : (r.librarian_name || 'Library Staff');
          return `
            <tr>
              <td><strong style="font-family:monospace;">${escHtml(r.transaction_code)}</strong></td>
              <td><span style="font-family:monospace;font-weight:700;">${escHtml(r.student_number)}</span><div style="font-size:11px;color:#64748b;">${escHtml(r.full_name)}</div></td>
              <td><strong>${escHtml(r.title)}</strong><div style="font-size:11px;color:#64748b;">${escHtml(r.book_code)}</div></td>
              <td>${escHtml(r.borrow_date)}</td>
              <td>${escHtml(r.due_date)}</td>
              <td>${r.actual_return_date ? escHtml(r.actual_return_date) : '<span style="color:#94a3b8;">Pending</span>'}</td>
              <td><span style="font-weight:700;font-size:11px;color:${stColor};text-transform:uppercase;">${escHtml(st)}</span><div style="font-size:10.5px;color:#64748b;">Cond: ${escHtml(condLabel)}</div></td>
              <td style="font-size:11.5px;color:#475569;">${escHtml(staffText)}</td>
            </tr>
          `;
        }).join('');
      }
    }

    // Populate Fines & Damaged/Lost Identical Replacement Ledger
    const finesAdminTbody = document.getElementById('adminFinesTbody');
    if (finesAdminTbody) {
      const allFines = engine ? engine.getFines() : [];
      if (allFines.length === 0) {
        finesAdminTbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:#94a3b8;padding:16px;">No overdue fines or pending replacements.</td></tr>';
      } else {
        finesAdminTbody.innerHTML = allFines.map(f => {
          const payBadge = f.paymentStatus === 'paid'
            ? '<span class="badge-status" style="background:#dcfce7;color:#166534;">PAID</span>'
            : (f.paymentStatus === 'waived'
              ? '<span class="badge-status" style="background:#e2e8f0;color:#475569;">WAIVED</span>'
              : '<span class="badge-status badge-overdue">UNPAID</span>');
          const replHtml = f.replacementStatus === 'pending_replacement'
            ? `<div style="margin-top:3px;font-size:11px;color:#b45309;font-weight:600;">⚠ Identical Replacement Required · ISBN: ${escHtml(f.isbn || 'N/A')} · Author: ${escHtml(f.author || 'N/A')} · Acc: ${escHtml(f.accessionNumber || 'N/A')}</div>`
            : (f.replacementStatus === 'replaced'
              ? '<div style="margin-top:3px;font-size:11px;color:#15803d;font-weight:600;">✓ Identical Replacement Verified &amp; Restored</div>'
              : '');
          return `
            <tr>
              <td><code style="font-size:11.5px;">${escHtml(f.ref)}</code></td>
              <td><strong>${escHtml(f.studentName)}</strong><div style="font-size:11px;color:#64748b;">${escHtml(f.studentNo)}</div></td>
              <td><strong>${escHtml(f.bookTitle)}</strong>${replHtml}</td>
              <td>${Number(f.overdueDays || 0)} day(s)</td>
              <td><strong style="color:#dc2626;">₱${Number(f.fineAmount || 0).toFixed(2)}</strong></td>
              <td>${payBadge}</td>
              <td>
                <div style="display:flex;gap:5px;flex-wrap:wrap;">
                  ${f.paymentStatus === 'unpaid' ? `
                    <button type="button" class="btn-tbl-sm btn-admin-settle" data-id="${Number(f.id)}" data-action="paid" style="color:#16a34a;">Mark Paid</button>
                    <button type="button" class="btn-tbl-sm btn-admin-settle" data-id="${Number(f.id)}" data-action="waived">Waive</button>
                  ` : ''}
                  ${f.replacementStatus === 'pending_replacement' ? `
                    <button type="button" class="btn-tbl-sm btn-admin-settle" data-id="${Number(f.id)}" data-action="replaced" style="color:#b45309;border-color:#fcd34d;background:#fffbeb;">Mark Replaced</button>
                  ` : ''}
                  ${f.paymentStatus !== 'unpaid' && f.replacementStatus !== 'pending_replacement' ? '<span style="font-size:11px;color:#64748b;">Settled</span>' : ''}
                </div>
              </td>
            </tr>
          `;
        }).join('');

        finesAdminTbody.querySelectorAll('.btn-admin-settle').forEach(btn => {
          btn.addEventListener('click', async function() {
            if (!engine) return;
            const fineId = this.getAttribute('data-id');
            const action = this.getAttribute('data-action');
            const ok = await engine.settleFineRemote(fineId, action);
            if (ok) {
              showToast(action === 'replaced' ? 'Identical book replacement verified and restored.' : `Fine marked as ${action.toUpperCase()}.`, 'success');
              render();
            } else {
              showToast('Failed to update fine/replacement record.', 'error');
            }
          });
        });
      }
    }

    // Filter & populate books table
    const bookSearchQ = (document.getElementById('adminBookSearchInput')?.value || '').trim().toLowerCase();
    const bookCatQ = document.getElementById('adminBookCategoryFilter')?.value || '';
    const bookAvailQ = document.getElementById('adminBookAvailFilter')?.value || 'all';
    const filteredBooks = books.filter(b => {
      const isArchived = b.status === 'archived';
      if (bookAvailQ === 'archived') {
        if (!isArchived) return false;
      } else {
        if (isArchived) return false;
      }
      if (bookCatQ && b.category !== bookCatQ) return false;
      if (bookAvailQ === 'available' && (b.availableCopies <= 0 || b.isRoomUseOnly)) return false;
      if (bookAvailQ === 'unavailable' && b.availableCopies > 0) return false;
      if (bookAvailQ === 'room_only' && !b.isRoomUseOnly) return false;
      if (!bookSearchQ) return true;
      return [b.id, b.accessionNumber, b.isbn, b.title, b.author, b.publisher, b.publicationYear, b.category, b.location, b.shelfLocation, b.classificationNumber]
        .some(val => String(val || '').toLowerCase().includes(bookSearchQ));
    });

    const bookCountBadge = document.getElementById('adminBookCountBadge');
    const poolSize = bookAvailQ === 'archived'
      ? books.filter(b => b.status === 'archived').length
      : activeCatalogBooks.length;
    if (bookCountBadge) {
      bookCountBadge.textContent = (bookSearchQ || bookCatQ || bookAvailQ !== 'all')
        ? `Showing ${filteredBooks.length} of ${poolSize}`
        : `${poolSize} ${poolSize === 1 ? 'book' : 'books'}`;
    }
    const clearSearchBtn = document.getElementById('clearBookSearchBtn');
    if (clearSearchBtn) {
      clearSearchBtn.style.display = (bookSearchQ || bookCatQ || bookAvailQ !== 'all') ? 'inline-flex' : 'none';
    }

    const booksTbody = document.getElementById('adminBooksTbody');
    if (filteredBooks.length === 0) {
      booksTbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:#94a3b8;padding:18px;">No books match the current search/filter.</td></tr>';
    } else {
      booksTbody.innerHTML = filteredBooks.map(b => {
        const isArchived = b.status === 'archived';
        const availStatusBadge = isArchived
          ? '<span style="display:inline-block;font-size:10.5px;font-weight:700;color:#475569;background:#e2e8f0;padding:2px 6px;border-radius:6px;">Archived</span>'
          : (b.isRoomUseOnly
            ? '<span style="display:inline-block;font-size:10.5px;font-weight:700;color:#b45309;background:#fef3c7;padding:2px 6px;border-radius:6px;">Room Use</span>'
            : (b.availableCopies > 0
              ? '<span style="display:inline-block;font-size:10.5px;font-weight:700;color:#166534;background:#dcfce7;padding:2px 6px;border-radius:6px;">Available</span>'
              : '<span style="display:inline-block;font-size:10.5px;font-weight:700;color:#dc2626;background:#fee2e2;padding:2px 6px;border-radius:6px;">Checked Out</span>'));
        const shelfHtml = b.shelfLocation
          ? `<div style="font-size:11px;color:#0f766e;font-weight:600;">Shelf: ${escHtml(b.shelfLocation)}</div>`
          : '';
        const colLabels = {
          circulation: 'Circulation',
          reference: 'Reference',
          filipiniana: 'Filipiniana',
          fiction: 'Fiction',
          special_collection: 'Special Coll.',
          periodical: 'Periodical'
        };
        const colBadge = colLabels[b.collectionType] || 'Circulation';
        return `
          <tr style="${isArchived ? 'opacity:0.75;' : ''}">
            <td>
              <strong style="font-family: monospace;">${escHtml(b.id)}</strong>
              <div style="font-size:11px;color:#64748b;font-family:monospace;">${escHtml(b.accessionNumber)}</div>
            </td>
            <td>${escHtml(b.isbn)}</td>
            <td><strong>${escHtml(b.title)}</strong><div style="font-size: 11.5px; color: #64748b;">${escHtml(b.author)}</div></td>
            <td>${b.publisher ? escHtml(b.publisher) : '<span style="color:#94a3b8;">N/A</span>'}<div style="font-size: 11.5px; color: #64748b;">${escHtml(b.publicationYear || '—')}</div></td>
            <td><span class="badge-status badge-borrowed">${escHtml(b.category)}</span><div style="font-size:10.5px;color:#0f766e;font-weight:700;margin-top:3px;">${escHtml(colBadge)}</div></td>
            <td>
              <div>${escHtml(b.location)}</div>
              ${shelfHtml}
              <div style="font-size:11px;color:#64748b;">Class: ${escHtml(b.classificationNumber)}</div>
            </td>
            <td>
              <div><strong style="color: ${b.availableCopies > 0 ? '#16a34a' : '#dc2626'};">${Number(b.availableCopies)}</strong> / ${Number(b.totalCopies)}</div>
              ${availStatusBadge}
            </td>
            <td>
              <div style="display:flex;gap:5px;flex-wrap:wrap;">
                <button type="button" class="btn-tbl-sm btn-book-qr" data-code="${escHtml(b.id)}" style="color:#00875a;border-color:#a7f3d0;background:#ecfdf5;">QR Label</button>
                <button type="button" class="btn-tbl-sm btn-view-copies" data-code="${escHtml(b.id)}" style="color:#0284c7;border-color:#bae6fd;">Copies</button>
                <button type="button" class="btn-tbl-sm btn-edit-book" data-code="${escHtml(b.id)}">Edit</button>
                ${isArchived
                  ? `<button type="button" class="btn-tbl-sm btn-archive-book" data-code="${escHtml(b.id)}" data-action="restore" style="color:#16a34a;border-color:#86efac;background:#f0fdf4;">Restore</button>`
                  : `<button type="button" class="btn-tbl-sm btn-archive-book" data-code="${escHtml(b.id)}" data-action="archive" style="color:#b45309;border-color:#fde68a;background:#fffbeb;">Archive</button>`}
              </div>
            </td>
          </tr>
        `;
      }).join('');
    }

    booksTbody.querySelectorAll('.btn-book-qr').forEach(btn => {
      btn.addEventListener('click', function() {
        const b = books.find(x => x.id === this.getAttribute('data-code'));
        if (b) openBookQrModal(b);
      });
    });

    booksTbody.querySelectorAll('.btn-view-copies').forEach(btn => {
      btn.addEventListener('click', function() {
        openBookCopiesModal(this.getAttribute('data-code'));
      });
    });

    booksTbody.querySelectorAll('.btn-edit-book').forEach(btn => {
      btn.addEventListener('click', function() {
        const b = books.find(x => x.id === this.getAttribute('data-code'));
        if (!b) return;
        document.getElementById('editBookCode').value = b.id;
        document.getElementById('editBookCodeDisplay').value = b.id;
        const accEl = document.getElementById('editBookAccession');
        if (accEl) accEl.value = b.accessionNumber === 'N/A' ? '' : (b.accessionNumber || '');
        const clsEl = document.getElementById('editBookClassification');
        if (clsEl) clsEl.value = b.classificationNumber || '005.1';
        document.getElementById('editBookIsbn').value = b.isbn === 'N/A' ? '' : b.isbn;
        document.getElementById('editBookTitle').value = b.title;
        document.getElementById('editBookAuthor').value = b.author;
        document.getElementById('editBookPublisher').value = b.publisher || '';
        document.getElementById('editBookYear').value = b.publicationYear || '';
        document.getElementById('editBookCategory').value = b.category;
        const editColEl = document.getElementById('editBookCollectionType');
        if (editColEl) editColEl.value = b.collectionType || 'circulation';
        document.getElementById('editBookCallNo').value = b.location;
        const shelfEl = document.getElementById('editBookShelfLocation');
        if (shelfEl) shelfEl.value = b.shelfLocation || '';
        document.getElementById('editBookCopies').value = b.totalCopies;
        document.getElementById('editBookRoomUse').checked = Boolean(b.isRoomUseOnly);
        const defaultMarc = JSON.stringify({
          '020': b.isbn,
          '082': b.classificationNumber || '005.1',
          '100': b.author,
          '245': b.title,
          '264': [b.publisher || 'N/A', b.publicationYear || ''].filter(Boolean).join(', '),
          '650': b.category,
          '852': b.location
        }, null, 2);
        document.getElementById('editBookMarcTags').value = b.marcTags || defaultMarc;
        document.getElementById('editBookModal').classList.add('active');
      });
    });

    booksTbody.querySelectorAll('.btn-archive-book').forEach(btn => {
      btn.addEventListener('click', async function() {
        const code = this.getAttribute('data-code');
        const action = this.getAttribute('data-action') || 'archive';
        const isRestore = action === 'restore';
        const confirmed = await askConfirmation(
          isRestore ? 'Restore Book' : 'Archive Book',
          isRestore
            ? `Restore book ${code} back to the active library catalog?`
            : `Move book ${code} to the archive? Its historical borrowing records will be preserved.`,
          isRestore ? 'Restore Book' : 'Archive Book'
        );
        if (!confirmed) return;
        const engine = window.CvsuCirculationEngine;
        if (engine && engine.API_BASE) {
          const res = await engine.archiveBookRemote(code, action);
          showToast(res.message, res.ok ? 'success' : 'error');
          if (res.ok) render();
        }
      });
    });
  }

  // Issue book handler (Live MySQL + 2-Book Limit + Room-Use-Only)
  document.getElementById('circIssueBtn').addEventListener('click', async function() {
    const studentNo = document.getElementById('circStudentNo').value.trim();
    const bookCode = document.getElementById('circBookSelect').value;
    if (!studentNo) { showToast('Please enter a student number.', 'error'); return; }
    if (!bookCode) { showToast('Please select a book.', 'error'); return; }

    const books = getBooksList();
    const b = books.find(x => x.id === bookCode);
    if (!b) return;

    const engine = window.CvsuCirculationEngine;
    if (!engine) return;

    const res = await engine.borrowRemote({
      studentNo,
      studentName: `Student ${studentNo}`,
      bookCode: b.id,
      bookTitle: b.title,
      callNo: b.location,
      loanType: '3_days',
      isRoomUseOnly: b.isRoomUseOnly
    });

    if (res.ok) {
      showToast(res.message, 'success');
      render();
    } else {
      showToast(res.message, 'error');
    }
  });

  // Random unique Book QR Code & Accession helpers
  function generateRandomBookCode() {
    const year = new Date().getFullYear();
    let hex = '';
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(3);
      window.crypto.getRandomValues(bytes);
      hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    } else {
      hex = Math.floor(0x100000 + Math.random() * 0xEFFFFF).toString(16).toUpperCase();
    }
    return `BK-${year}-${hex}`;
  }

  function generateRandomAccessionNo() {
    const year = new Date().getFullYear();
    const num = Math.floor(10000 + Math.random() * 90000);
    return `ACC-${year}-${num}`;
  }

  // Book QR Preview & Print Modal
  let activeQrModalBook = null;
  const bookQrModal = document.getElementById('bookQrPreviewModal');

  function openBookQrModal(book) {
    if (!book || !bookQrModal) return;
    activeQrModalBook = book;

    const code = book.id || book.book_code || '';
    const acc = book.accessionNumber || book.accession_number || 'N/A';
    const callNo = book.location || book.call_number || 'N/A';
    const title = book.title || 'Untitled Book';
    const author = book.author || 'Unknown Author';
    const isRoomOnly = Boolean(book.isRoomUseOnly || Number(book.is_room_use_only) === 1);

    const codeEl = document.getElementById('qrModalBookCode');
    const accEl = document.getElementById('qrModalAccession');
    const callEl = document.getElementById('qrModalCallNo');
    const titleEl = document.getElementById('qrModalTitle');
    const authorEl = document.getElementById('qrModalAuthor');
    const badgeEl = document.getElementById('qrModalTypeBadge');
    const sheetLink = document.getElementById('openInQrSheetLink');
    const qrBox = document.getElementById('adminBookQrCanvasBox');

    if (codeEl) codeEl.textContent = code;
    if (accEl) accEl.textContent = acc;
    if (callEl) callEl.textContent = callNo;
    if (titleEl) titleEl.textContent = title;
    if (authorEl) authorEl.textContent = author;
    if (badgeEl) {
      badgeEl.textContent = isRoomOnly ? 'ROOM USE ONLY' : 'CIRCULATING';
      badgeEl.style.background = isRoomOnly ? '#fef08a' : '#dcfce7';
      badgeEl.style.color = isRoomOnly ? '#854d0e' : '#166534';
    }
    if (sheetLink) {
      sheetLink.href = `pages/books/books-qr.html?code=${encodeURIComponent(code)}`;
    }

    if (qrBox && typeof QRCode !== 'undefined') {
      const payload = {
        type: 'CVSU_BOOK_QR',
        bookCode: code,
        callNo: callNo,
        acc: acc,
        title: title.substring(0, 36),
        roomOnly: isRoomOnly ? 1 : 0
      };
      qrBox.innerHTML = '';
      try {
        new QRCode(qrBox, {
          text: JSON.stringify(payload),
          width: 164,
          height: 164,
          correctLevel: 1,
          colorDark: '#00875a',
          colorLight: '#ffffff'
        });
      } catch (qrErr) {
        qrBox.innerHTML = '';
        new QRCode(qrBox, {
          text: `CVSU:${code}|${callNo}|${acc}`,
          width: 164,
          height: 164,
          correctLevel: 1,
          colorDark: '#00875a',
          colorLight: '#ffffff'
        });
      }
    }

    bookQrModal.classList.add('active');
  }

  document.getElementById('closeBookQrModalBtn')?.addEventListener('click', () => bookQrModal?.classList.remove('active'));
  document.getElementById('closeBookQrFooterBtn')?.addEventListener('click', () => bookQrModal?.classList.remove('active'));
  bookQrModal?.addEventListener('click', (e) => {
    if (e.target === bookQrModal) bookQrModal.classList.remove('active');
  });

  document.getElementById('printAdminBookQrBtn')?.addEventListener('click', function() {
    if (!activeQrModalBook) return;
    const qrBox = document.getElementById('adminBookQrCanvasBox');
    const canvas = qrBox?.querySelector('canvas');
    const qrSrc = canvas ? canvas.toDataURL('image/png') : (qrBox?.querySelector('img')?.src || '');
    const code = activeQrModalBook.id || activeQrModalBook.book_code || '';
    const acc = activeQrModalBook.accessionNumber || activeQrModalBook.accession_number || 'N/A';
    const callNo = activeQrModalBook.location || activeQrModalBook.call_number || 'N/A';
    const title = activeQrModalBook.title || 'Untitled Book';
    const author = activeQrModalBook.author || 'Unknown Author';
    const isRoomOnly = Boolean(activeQrModalBook.isRoomUseOnly || Number(activeQrModalBook.is_room_use_only) === 1);

    const win = window.open('', '_blank', 'width=420,height=540');
    if (!win) {
      showToast('Allow popups to print the Book QR Label.', 'error');
      return;
    }
    win.document.write(`<!DOCTYPE html><html><head><title>Book QR Label - ${escHtml(code)}</title></head><body style="font-family:Arial,sans-serif;padding:24px;display:flex;justify-content:center;color:#0f172a;">
      <div style="width:270px;border:2px solid #00875a;border-radius:10px;padding:16px;text-align:center;">
        <div style="border-bottom:2px solid #00875a;padding-bottom:6px;margin-bottom:12px;">
          <div style="font-size:13px;font-weight:800;color:#00875a;">CAVITE STATE UNIVERSITY</div>
          <div style="font-size:10px;color:#475569;">Imus Campus Library &bull; Book Identification QR</div>
        </div>
        ${qrSrc ? `<img src="${qrSrc}" alt="QR ${escHtml(code)}" style="width:164px;height:164px;display:block;margin:0 auto 12px;">` : ''}
        <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;padding:10px;text-align:left;font-size:11.5px;line-height:1.5;">
          <div><strong>BOOK QR ID:</strong> <span style="font-family:monospace;">${escHtml(code)}</span></div>
          <div><strong>ACCESSION #:</strong> <span style="font-family:monospace;">${escHtml(acc)}</span></div>
          <div><strong>CALL NUMBER:</strong> <span style="font-family:monospace;color:#00875a;font-weight:700;">${escHtml(callNo)}</span></div>
          <div style="font-weight:700;margin-top:6px;padding-top:6px;border-top:1px dashed #cbd5e1;">${escHtml(title)}</div>
          <div style="font-size:10.5px;color:#475569;margin-top:4px;">${escHtml(author)} &bull; <strong>${isRoomOnly ? 'ROOM USE ONLY' : 'CIRCULATING'}</strong></div>
        </div>
      </div>
      <script>window.onload = function(){ window.print(); };<\/script>
    </body></html>`);
    win.document.close();
  });

  // Add book modal handlers (with auto-generated random Book QR Code)
  const modal = document.getElementById('addBookModal');
  function prefillRandomBookIds() {
    const codeInput = document.getElementById('newBookCode');
    const accInput = document.getElementById('newBookAccession');
    if (codeInput) codeInput.value = generateRandomBookCode();
    if (accInput && !accInput.value.trim()) accInput.value = generateRandomAccessionNo();
  }
  document.getElementById('openAddBookBtn').addEventListener('click', () => {
    const form = document.getElementById('addBookForm');
    if (form) form.reset();
    prefillRandomBookIds();
    modal.classList.add('active');
  });
  document.getElementById('regenBookCodeBtn')?.addEventListener('click', () => {
    const codeInput = document.getElementById('newBookCode');
    if (codeInput) codeInput.value = generateRandomBookCode();
  });
  document.getElementById('closeAddBookBtn').addEventListener('click', () => modal.classList.remove('active'));
  document.getElementById('cancelAddBookBtn').addEventListener('click', () => modal.classList.remove('active'));

  document.getElementById('addBookForm').addEventListener('submit', async function(e) {
    e.preventDefault();
    const code = document.getElementById('newBookCode').value.trim() || generateRandomBookCode();
    const accessionNumber = document.getElementById('newBookAccession')?.value.trim() || '';
    const classification = document.getElementById('newBookClassification')?.value.trim() || '005.1';
    const isbn = document.getElementById('newBookIsbn').value.trim();
    const title = document.getElementById('newBookTitle').value.trim();
    const author = document.getElementById('newBookAuthor').value.trim();
    const publisher = document.getElementById('newBookPublisher').value.trim();
    const pubYear = document.getElementById('newBookYear').value.trim();
    const cat = document.getElementById('newBookCategory').value;
    const collectionType = document.getElementById('newBookCollectionType')?.value || 'circulation';
    const callNo = document.getElementById('newBookCallNo').value.trim();
    const shelfLocation = document.getElementById('newBookShelfLocation')?.value.trim() || '';
    const copies = parseInt(document.getElementById('newBookCopies').value, 10) || 1;
    const isRoomUseOnly = document.getElementById('newBookRoomUse').checked;
    const marcTags = document.getElementById('newBookMarcTags')?.value.trim() || '';

    const engine = window.CvsuCirculationEngine;
    if (engine && engine.API_BASE) {
      const res = await engine.addBookRemote({
        bookCode: code,
        accessionNumber,
        classification,
        isbn: isbn,
        title: title,
        author: author,
        publisher: publisher,
        publicationYear: pubYear,
        category: cat,
        collectionType,
        callNumber: callNo || undefined,
        shelfLocation: shelfLocation || undefined,
        totalCopies: copies,
        isRoomUseOnly: isRoomUseOnly,
        marcTags: marcTags || undefined
      });
      if (res.ok) {
        await engine.syncFromServer({ includeArchived: true });
        modal.classList.remove('active');
        this.reset();
        showToast(res.message, 'success');
        render();
        if (res.data) {
          openBookQrModal({
            id: res.data.book_code,
            accessionNumber: res.data.accession_number,
            location: res.data.call_number,
            title: res.data.title,
            author: res.data.author,
            isRoomUseOnly: Number(res.data.is_room_use_only) === 1
          });
        }
        return;
      } else {
        showToast(res.message || 'Could not add book.', 'error');
        return;
      }
    }

    const books = getBooksList();
    const createdLocal = {
      id: code,
      accessionNumber: accessionNumber || generateRandomAccessionNo(),
      classificationNumber: classification,
      isbn: isbn || ('978-' + Math.floor(1000000000 + Math.random() * 9000000000)),
      title: title,
      author: author,
      publisher: publisher,
      publicationYear: pubYear,
      category: cat,
      collectionType,
      location: callNo || ('Section ' + cat.substring(0, 3).toUpperCase()),
      totalCopies: copies,
      availableCopies: copies,
      isRoomUseOnly: isRoomUseOnly,
      marcTags: marcTags
    };
    books.push(createdLocal);

    localStorage.setItem(STORAGE_BOOKS_KEY, JSON.stringify(books));
    modal.classList.remove('active');
    this.reset();
    showToast(`Book "${title}" registered with QR ${createdLocal.id}!`, 'success');
    render();
    openBookQrModal(createdLocal);
  });

  // Edit Book modal handlers
  const editBookModal = document.getElementById('editBookModal');
  document.getElementById('closeEditBookBtn').addEventListener('click', () => editBookModal.classList.remove('active'));
  document.getElementById('cancelEditBookBtn').addEventListener('click', () => editBookModal.classList.remove('active'));
  document.getElementById('editBookForm').addEventListener('submit', async function(e) {
    e.preventDefault();
    const engine = window.CvsuCirculationEngine;
    if (!engine || !engine.API_BASE) return;
    const res = await engine.updateBookRemote({
      bookCode: document.getElementById('editBookCode').value.trim(),
      accessionNumber: document.getElementById('editBookAccession')?.value.trim() || undefined,
      classification: document.getElementById('editBookClassification')?.value.trim() || undefined,
      isbn: document.getElementById('editBookIsbn').value.trim(),
      title: document.getElementById('editBookTitle').value.trim(),
      author: document.getElementById('editBookAuthor').value.trim(),
      publisher: document.getElementById('editBookPublisher').value.trim(),
      publicationYear: document.getElementById('editBookYear').value.trim(),
      category: document.getElementById('editBookCategory').value.trim(),
      collectionType: document.getElementById('editBookCollectionType')?.value || 'circulation',
      callNumber: document.getElementById('editBookCallNo').value.trim(),
      shelfLocation: document.getElementById('editBookShelfLocation')?.value.trim() || '',
      totalCopies: parseInt(document.getElementById('editBookCopies').value, 10) || 1,
      isRoomUseOnly: document.getElementById('editBookRoomUse').checked,
      marcTags: document.getElementById('editBookMarcTags').value.trim()
    });
    showToast(res.message, res.ok ? 'success' : 'error');
    if (res.ok) {
      await engine.syncFromServer({ includeArchived: true });
      editBookModal.classList.remove('active');
      render();
    }
  });

  // Per-Copy Barcode Tracking modal helper
  async function openBookCopiesModal(bookCode) {
    const copiesModal = document.getElementById('bookCopiesModal');
    const titleEl = document.getElementById('bookCopiesModalTitle');
    const metaEl = document.getElementById('bookCopiesMeta');
    const tbody = document.getElementById('bookCopiesTbody');
    if (!copiesModal || !tbody) return;
    const engine = window.CvsuCirculationEngine;
    if (titleEl) titleEl.textContent = `Copy-Level Tracking — ${bookCode}`;
    tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:#94a3b8;padding:14px;">Loading copies...</td></tr>';
    copiesModal.classList.add('active');
    if (!engine || !engine.API_BASE) {
      tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:#94a3b8;padding:14px;">Copy barcode tracking requires active MySQL server.</td></tr>';
      return;
    }
    try {
      const res = await fetch(`${engine.API_BASE}books/copies.php?book_code=${encodeURIComponent(bookCode)}`, { credentials: 'same-origin' });
      const json = await res.json();
      if (!res.ok || json.status !== 'success') {
        tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:#dc2626;padding:14px;">${escHtml(json.message || 'Could not load copies.')}</td></tr>`;
        return;
      }
      if (metaEl && json.book) {
        metaEl.innerHTML = `<strong>${escHtml(json.book.title)}</strong> · Accession: <code>${escHtml(json.book.accession_number)}</code> · Total Copies: <strong>${Number(json.book.total_copies)}</strong>`;
      }
      const statuses = ['available', 'borrowed', 'damaged', 'lost', 'room_use'];
      tbody.innerHTML = (json.data || []).map(cp => `
        <tr data-copy-id="${Number(cp.id)}">
          <td><strong>Copy #${Number(cp.copy_number)}</strong></td>
          <td><code style="font-weight:700;color:#00875a;">${escHtml(cp.copy_barcode)}</code></td>
          <td>
            <select class="form-control copy-status-sel" style="padding:4px 6px;font-size:12px;background:#fff;">
              ${statuses.map(st => `<option value="${st}" ${cp.condition_status === st ? 'selected' : ''}>${st}</option>`).join('')}
            </select>
          </td>
          <td>
            <div style="display:flex;gap:6px;align-items:center;">
              <input type="text" class="form-control copy-notes-inp" value="${escHtml(cp.notes || '')}" placeholder="Copy note..." style="padding:4px 8px;font-size:12px;">
              <button type="button" class="btn-tbl-sm btn-save-copy" data-id="${Number(cp.id)}">Save</button>
            </div>
          </td>
        </tr>
      `).join('');
      tbody.querySelectorAll('.btn-save-copy').forEach(btn => {
        btn.addEventListener('click', async function() {
          const row = this.closest('tr');
          const id = Number(this.getAttribute('data-id'));
          const condition_status = row.querySelector('.copy-status-sel').value;
          const notes = row.querySelector('.copy-notes-inp').value.trim();
          const updRes = await fetch(`${engine.API_BASE}books/copies.php`, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, condition_status, notes })
          });
          const updJson = await updRes.json();
          showToast(updJson.message || 'Copy updated.', updRes.ok && updJson.status === 'success' ? 'success' : 'error');
        });
      });
    } catch (err) {
      tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:#dc2626;padding:14px;">Network error loading copies.</td></tr>';
    }
  }
  const closeBookCopiesBtn = document.getElementById('closeBookCopiesBtn');
  if (closeBookCopiesBtn) {
    closeBookCopiesBtn.addEventListener('click', () => document.getElementById('bookCopiesModal').classList.remove('active'));
  }

  // Registered Students Management
  let cachedStudents = [];
  function renderStudentsTable(query = '') {
    const tbody = document.getElementById('adminStudentsTbody');
    if (!tbody) return;
    const q = query.trim().toLowerCase();
    const statusFilter = document.getElementById('studentStatusFilter')?.value || 'active_all';
    const filtered = cachedStudents.filter(s => {
      const st = s.account_status || 'active';
      if (statusFilter === 'active_all' && st === 'archived') return false;
      if (statusFilter !== 'active_all' && st !== statusFilter) return false;
      if (!q) return true;
      return (
        String(s.student_number || '').toLowerCase().includes(q) ||
        String(s.full_name || '').toLowerCase().includes(q) ||
        String(s.course || '').toLowerCase().includes(q) ||
        String(s.email || '').toLowerCase().includes(q)
      );
    });

    if (filtered.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:#94a3b8;padding:18px;">No student records match the current filter.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered.map(s => {
      const isArchived = s.account_status === 'archived';
      const statusColor = s.account_status === 'active'
        ? '#16a34a'
        : (s.account_status === 'suspended' ? '#dc2626' : '#64748b');
      const patronType = String(s.patron_type || 'student').toLowerCase();
      const patronBadge = patronType !== 'student'
        ? `<span style="display:inline-block;margin-left:6px;padding:1px 6px;border-radius:4px;font-size:10px;font-weight:700;background:#e0f2fe;color:#0369a1;text-transform:uppercase;">${escHtml(patronType.replace('_', ' '))}</span>`
        : '';
      return `
        <tr style="${isArchived ? 'opacity:0.75;' : ''}">
          <td><strong style="font-family:monospace;">${escHtml(s.student_number)}</strong>${patronBadge}</td>
          <td><strong>${escHtml(s.full_name)}</strong><div style="font-size:11.5px;color:#64748b;">${escHtml(s.campus || 'Imus Campus')}</div></td>
          <td>${escHtml(s.course)}<div style="font-size:11.5px;color:#64748b;">${escHtml(s.year_level)}</div></td>
          <td>${escHtml(s.mobile_number)}<div style="font-size:11.5px;color:#64748b;">${escHtml(s.email)}</div></td>
          <td><strong>${Number(s.active_loans_count || 0)}</strong> / 2</td>
          <td><span style="font-weight:700;font-size:11.5px;color:${statusColor};text-transform:uppercase;">${escHtml(s.account_status)}</span></td>
          <td>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" class="btn-tbl-sm btn-student-qr btn-qr-accent" data-sno="${escHtml(s.student_number)}">QR Pass</button>
              <button type="button" class="btn-tbl-sm btn-clearance-student" data-sno="${escHtml(s.student_number)}" style="color:#0f766e;border-color:#99f6e4;">Clearance</button>
              <button type="button" class="btn-tbl-sm btn-edit-student" data-sno="${escHtml(s.student_number)}">Edit</button>
              ${isArchived
                ? `<button type="button" class="btn-tbl-sm btn-archive-student" data-sno="${escHtml(s.student_number)}" data-action="restore" style="color:#16a34a;border-color:#86efac;background:#f0fdf4;">Restore</button>`
                : `<button type="button" class="btn-tbl-sm btn-archive-student" data-sno="${escHtml(s.student_number)}" data-action="archive" style="color:#b45309;border-color:#fde68a;background:#fffbeb;">Archive</button>`}
            </div>
          </td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.btn-student-qr').forEach(btn => {
      btn.addEventListener('click', function() {
        const stu = cachedStudents.find(x => x.student_number === this.getAttribute('data-sno'));
        if (stu) openAccountQrPassModal('student', stu);
      });
    });

    tbody.querySelectorAll('.btn-clearance-student').forEach(btn => {
      btn.addEventListener('click', function() {
        const stu = cachedStudents.find(x => x.student_number === this.getAttribute('data-sno'));
        if (stu) openClearanceCertificateModal(stu);
      });
    });

    tbody.querySelectorAll('.btn-edit-student').forEach(btn => {
      btn.addEventListener('click', function() {
        const s = cachedStudents.find(x => x.student_number === this.getAttribute('data-sno'));
        if (!s) return;
        document.getElementById('editStudentNumber').value = s.student_number;
        document.getElementById('editStudentNumberDisplay').value = s.student_number;
        document.getElementById('editStudentStatus').value = s.account_status || 'active';
        document.getElementById('editStudentName').value = s.full_name || '';
        document.getElementById('editStudentEmail').value = s.email || '';
        document.getElementById('editStudentMobile').value = s.mobile_number || '';
        const editPatronEl = document.getElementById('editStudentPatronType');
        if (editPatronEl) editPatronEl.value = s.patron_type || 'student';
        const editCourseEl = document.getElementById('editStudentCourse');
        if (editCourseEl) {
          const courseVal = s.course || 'BS Information Technology';
          const hasOpt = Array.from(editCourseEl.options).some(opt => opt.value === courseVal);
          if (!hasOpt) {
            const opt = document.createElement('option');
            opt.value = courseVal;
            opt.textContent = courseVal;
            editCourseEl.appendChild(opt);
          }
          editCourseEl.value = courseVal;
        }
        document.getElementById('editStudentYear').value = s.year_level || '1st Year';
        document.getElementById('editStudentModal').classList.add('active');
      });
    });

    tbody.querySelectorAll('.btn-archive-student').forEach(btn => {
      btn.addEventListener('click', async function() {
        const sno = this.getAttribute('data-sno');
        const action = this.getAttribute('data-action') || 'archive';
        const isRestore = action === 'restore';
        const confirmed = await askConfirmation(
          isRestore ? 'Restore Student' : 'Archive Student',
          isRestore
            ? `Restore student ${sno} back to active library borrowers?`
            : `Archive student ${sno}? They will not be able to borrow while archived, but all past transaction history will be preserved.`,
          isRestore ? 'Restore Student' : 'Archive Student'
        );
        if (!confirmed) return;
        const engine = window.CvsuCirculationEngine;
        if (!engine || !engine.API_BASE) return;
        const res = await engine.archiveStudentRemote(sno, action);
        showToast(res.message, res.ok ? 'success' : 'error');
        if (res.ok) {
          await loadStudents();
          render();
        }
      });
    });
  }

  async function loadStudents() {
    const engine = window.CvsuCirculationEngine;
    if (!engine || !engine.API_BASE) return;
    const res = await engine.listStudentsRemote();
    if (res.ok) {
      cachedStudents = res.data;
      const q = document.getElementById('studentSearchInput')?.value || '';
      renderStudentsTable(q);
      const stuCntEl = document.getElementById('adminTotalStudents');
      if (stuCntEl) {
        stuCntEl.textContent = cachedStudents.filter(s => s.account_status !== 'archived').length;
      }
    }
  }

  const studentSearchInput = document.getElementById('studentSearchInput');
  if (studentSearchInput) {
    studentSearchInput.addEventListener('input', function() {
      renderStudentsTable(this.value);
    });
  }
  const studentStatusFilter = document.getElementById('studentStatusFilter');
  if (studentStatusFilter) {
    studentStatusFilter.addEventListener('change', function() {
      renderStudentsTable(document.getElementById('studentSearchInput')?.value || '');
    });
  }

  // Staff-Only Student Registration Module
  const registerStudentForm = document.getElementById('registerStudentForm');
  document.getElementById('openRegisterStudentBtn')?.addEventListener('click', () => {
    const navBtn = document.querySelector('.admin-nav-btn[data-admin-view="student-register"]');
    if (navBtn) navBtn.click();
    document.getElementById('regStudentNumber')?.focus();
  });
  registerStudentForm?.addEventListener('submit', async function(e) {
    e.preventDefault();
    const engine = window.CvsuCirculationEngine;
    if (!engine || !engine.API_BASE) {
      showToast('Registering a student requires an active server connection.', 'error');
      return;
    }
    const mobileVal = document.getElementById('regStudentMobile').value.trim();
    if (!/^09\d{9}$/.test(mobileVal)) {
      showToast('Mobile number must be 11 digits starting with 09 (e.g. 09171234567).', 'error');
      document.getElementById('regStudentMobile')?.focus();
      return;
    }
    const submitBtn = document.getElementById('submitRegisterStudentBtn');
    const origText = submitBtn ? submitBtn.textContent : '';
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Registering...';
    }
    try {
      const res = await engine.createStudentRemote({
        studentNumber: document.getElementById('regStudentNumber').value.trim(),
        patronType: document.getElementById('regStudentPatronType')?.value || 'student',
        dateOfBirth: document.getElementById('regStudentDob').value,
        fullName: document.getElementById('regStudentName').value.trim(),
        email: document.getElementById('regStudentEmail').value.trim(),
        mobileNumber: mobileVal,
        course: document.getElementById('regStudentCourse').value.trim(),
        yearLevel: document.getElementById('regStudentYear').value,
        password: document.getElementById('regStudentPassword').value
      });
      showToast(res.message, res.ok ? 'success' : 'error');
      if (res.ok) {
        registerStudentForm.reset();
        await loadStudents();
        render();
        if (res.data) {
          openAccountQrPassModal('student', res.data);
        }
      }
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = origText;
      }
    }
  });

  const editStudentModal = document.getElementById('editStudentModal');
  document.getElementById('closeEditStudentBtn').addEventListener('click', () => editStudentModal.classList.remove('active'));
  document.getElementById('cancelEditStudentBtn').addEventListener('click', () => editStudentModal.classList.remove('active'));
  document.getElementById('editStudentForm').addEventListener('submit', async function(e) {
    e.preventDefault();
    const engine = window.CvsuCirculationEngine;
    if (!engine || !engine.API_BASE) return;
    const res = await engine.updateStudentRemote({
      studentNumber: document.getElementById('editStudentNumber').value.trim(),
      patronType: document.getElementById('editStudentPatronType')?.value || 'student',
      accountStatus: document.getElementById('editStudentStatus').value,
      fullName: document.getElementById('editStudentName').value.trim(),
      email: document.getElementById('editStudentEmail').value.trim(),
      mobileNumber: document.getElementById('editStudentMobile').value.trim(),
      course: document.getElementById('editStudentCourse').value.trim(),
      yearLevel: document.getElementById('editStudentYear').value
    });
    showToast(res.message, res.ok ? 'success' : 'error');
    if (res.ok) {
      editStudentModal.classList.remove('active');
      await loadStudents();
    }
  });

  let selectedClearanceData = null;
  function openClearanceCertificateModal(stu) {
    const engine = window.CvsuCirculationEngine;
    const modal = document.getElementById('clearanceCertModal');
    const bodyEl = document.getElementById('clearanceModalBody');
    const printBtn = document.getElementById('printClearanceCertBtn');
    const activeLoans = engine ? engine.getActiveLoansForStudent(stu.student_number) : [];
    const unpaidFines = engine ? engine.getUnpaidFinesForStudent(stu.student_number) : [];
    const todayStr = engine ? engine.toYmd(new Date()) : new Date().toISOString().split('T')[0];
    const accruedOverdue = activeLoans.reduce((s, l) => s + (engine ? engine.calculateOverdueFine(l.dueDate, todayStr).fineAmount : 0), 0);
    const unpaidSum = unpaidFines.reduce((s, f) => s + Number(f.fineAmount || 0), 0) + accruedOverdue;
    const isCleared = activeLoans.length === 0 && unpaidSum <= 0 && (stu.account_status || 'active') === 'active';

    selectedClearanceData = { stu, activeLoans, unpaidSum, isCleared, todayStr };
    const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

    if (bodyEl) {
      bodyEl.innerHTML = `
        <div style="padding: 12px 14px; border-radius: 8px; border: 1px solid ${isCleared ? '#86efac' : '#fecaca'}; background: ${isCleared ? '#f0fdf4' : '#fef2f2'}; margin-bottom: 12px;">
          <strong style="color: ${isCleared ? '#166534' : '#dc2626'}; font-size: 14px;">
            ${isCleared ? 'CLEARED FOR SEMESTRAL / GRADUATION CLEARANCE' : 'HOLD: PENDING LIBRARY OBLIGATIONS'}
          </strong>
          <div style="font-size: 12px; color: #334155; margin-top: 4px;">
            Student: <strong>${esc(stu.full_name)}</strong> (${esc(stu.student_number)}) • ${esc(stu.course)} (${esc(stu.year_level)})
          </div>
        </div>
        <div style="font-size: 12.5px; line-height: 1.7; color: #0f172a;">
          <div>• Account Status: <strong>${esc((stu.account_status || 'active').toUpperCase())}</strong></div>
          <div>• Unreturned Active Books: <strong>${activeLoans.length}</strong></div>
          <div>• Unpaid / Accrued Fines: <strong>₱${unpaidSum.toFixed(2)}</strong></div>
        </div>
      `;
    }
    if (printBtn) {
      printBtn.disabled = !isCleared;
      printBtn.style.opacity = isCleared ? '1' : '0.5';
    }
    if (modal) modal.classList.add('active');
  }

  const clearanceModal = document.getElementById('clearanceCertModal');
  document.getElementById('closeClearanceModalBtn')?.addEventListener('click', () => clearanceModal?.classList.remove('active'));
  document.getElementById('cancelClearanceBtn')?.addEventListener('click', () => clearanceModal?.classList.remove('active'));
  document.getElementById('printClearanceCertBtn')?.addEventListener('click', function() {
    if (!selectedClearanceData || !selectedClearanceData.isCleared) return;
    const { stu, todayStr } = selectedClearanceData;
    const admin = getAdmin();
    const win = window.open('', '_blank', 'width=760,height=620');
    if (!win) {
      showToast('Allow popups to print Library Clearance Certificate.', 'error');
      return;
    }
    const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    win.document.write(`<!DOCTYPE html><html><head><title>Library Clearance - ${esc(stu.student_number)}</title></head><body style="font-family:Arial,sans-serif;padding:40px;color:#0f172a;">
      <div style="border:3px double #065f46;padding:30px;border-radius:10px;">
        <h2 style="margin:0;text-align:center;color:#065f46;">CAVITE STATE UNIVERSITY — IMUS CAMPUS</h2>
        <p style="margin:4px 0 22px 0;text-align:center;font-size:13px;color:#475569;">UNIVERSITY LIBRARY &amp; LEARNING RESOURCES CENTER</p>
        <h3 style="text-align:center;text-decoration:underline;margin:0 0 20px 0;">CERTIFICATE OF LIBRARY CLEARANCE</h3>
        <p style="font-size:14px;line-height:1.7;">This certifies that <strong>${esc(stu.full_name)}</strong> (Student No. <strong>${esc(stu.student_number)}</strong>), enrolled in <strong>${esc(stu.course)} (${esc(stu.year_level)})</strong>, has <strong>NO unreturned books and NO unsettled library fines</strong> as of <strong>${esc(todayStr)}</strong>.</p>
        <div style="margin-top:44px;display:flex;justify-content:space-between;font-size:13px;">
          <div>Issued by: <strong>${esc(admin.fullName)}</strong><br><span style="color:#475569;">${esc(admin.role)} (${esc(admin.employeeId)})</span></div>
          <div>Clearance Ref: <strong>CLR-${esc(stu.student_number)}-${esc(todayStr.replace(/-/g, ''))}</strong><br><span style="color:#16a34a;font-weight:700;">STATUS: CLEARED</span></div>
        </div>
      </div>
      <script>window.print();<\/script>
    </body></html>`);
    win.document.close();
  });

  document.getElementById('batchPrintStudentQrBtn')?.addEventListener('click', function() {
    const q = (document.getElementById('studentSearchInput')?.value || '').trim().toLowerCase();
    const list = cachedStudents.filter(s => !q || String(s.student_number).toLowerCase().includes(q) || String(s.full_name).toLowerCase().includes(q) || String(s.course).toLowerCase().includes(q));
    if (list.length === 0) {
      showToast('No registered students match the current filter.', 'error');
      return;
    }
    const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const cardsHtml = list.map(stu => {
      let qrImg = '';
      if (typeof QRCode !== 'undefined') {
        const temp = document.createElement('div');
        temp.style.position = 'absolute';
        temp.style.left = '-9999px';
        document.body.appendChild(temp);
        try {
          const batchPayload = window.CvsuQrPassUtils
            ? window.CvsuQrPassUtils.buildStudentPayload(stu)
            : {
                type: 'CVSU_STUDENT_QR',
                studentNo: stu.student_number,
                name: stu.full_name,
                course: stu.course,
                ...(stu.qr_login_token ? { loginToken: stu.qr_login_token } : {})
              };
          new QRCode(temp, {
            text: JSON.stringify(batchPayload),
            width: 110,
            height: 110,
            correctLevel: 1,
            colorDark: '#00875a',
            colorLight: '#ffffff'
          });
          const canvas = temp.querySelector('canvas');
          const src = canvas ? canvas.toDataURL('image/png') : (temp.querySelector('img')?.src || '');
          if (src) qrImg = `<img src="${src}" style="width:110px;height:110px;">`;
        } finally {
          temp.remove();
        }
      }
      return `
        <div style="border:1.5px solid #00875a;border-radius:8px;padding:12px;text-align:center;page-break-inside:avoid;">
          <div style="font-size:10px;font-weight:800;color:#00875a;border-bottom:1px solid #00875a;padding-bottom:4px;margin-bottom:8px;">CvSU IMUS LIBRARY PASS</div>
          ${qrImg}
          <div style="font-family:monospace;font-weight:800;font-size:12px;margin-top:6px;">${esc(stu.student_number)}</div>
          <div style="font-size:11.5px;font-weight:700;">${esc(stu.full_name)}</div>
          <div style="font-size:10px;color:#475569;">${esc(stu.course)} · ${esc(stu.year_level)}</div>
        </div>
      `;
    }).join('');

    const win = window.open('', '_blank', 'width=940,height=720');
    if (!win) {
      showToast('Allow popups to print Batch Student QR Passes.', 'error');
      return;
    }
    win.document.write(`<!DOCTYPE html><html><head><title>Batch Student QR Passes</title></head><body style="font-family:Arial,sans-serif;padding:20px;">
      <h3 style="margin:0 0 12px 0;color:#065f46;">CvSU Imus Library — Batch Student QR ID Cards (${list.length})</h3>
      <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;">${cardsHtml}</div>
      <script>window.print();<\/script>
    </body></html>`);
    win.document.close();
  });

  document.getElementById('loanMonitorFilter')?.addEventListener('change', render);
  document.getElementById('exportOverdueFollowupBtn')?.addEventListener('click', function() {
    const engine = window.CvsuCirculationEngine;
    if (!engine) return;
    const todayStr = engine.toYmd(new Date());
    const overdueLoans = engine.getLoans().filter(l => (l.status === 'borrowed' || l.status === 'overdue') && engine.calculateOverdueFine(l.dueDate, todayStr).isOverdue);
    if (overdueLoans.length === 0) {
      showToast('No overdue books right now.', 'info');
      return;
    }
    const rows = overdueLoans.map(l => {
      const calc = engine.calculateOverdueFine(l.dueDate, todayStr);
      return [l.ref, l.studentNo, l.studentName || '', l.bookTitle, l.borrowDate, l.dueDate, calc.overdueDays, calc.fineAmount.toFixed(2)];
    });
    const csv = [['Transaction Code', 'Student No', 'Student Name', 'Book Title', 'Borrow Date', 'Due Date', 'Chargeable Days', 'Accrued Fine (PHP)'], ...rows]
      .map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cvsu_overdue_followup_${todayStr}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`Exported ${overdueLoans.length} overdue follow-up record(s).`, 'success');
  });

  // Logout handler (topbar & sidebar)
  const handleAdminLogout = function() {
    showToast('Admin session terminated.', 'info');
    if (window.CvsuRouteGuard) {
      window.CvsuRouteGuard.logout('../index.html', SESSION_ADMIN_KEY);
      return;
    }
    sessionStorage.removeItem(SESSION_ADMIN_KEY);
    setTimeout(() => window.location.href = '../index.html', 500);
  };
  document.getElementById('adminLogoutBtn').addEventListener('click', handleAdminLogout);
  const sidebarLogoutBtn = document.getElementById('sidebarAdminLogoutBtn');
  if (sidebarLogoutBtn) sidebarLogoutBtn.addEventListener('click', handleAdminLogout);

  // Collapsible Sidebar & Module View Switcher
  function initAdminSidebar() {
    const SIDEBAR_PREF_KEY = 'cvsu_admin_sidebar_collapsed';
    const sidebarToggleBtn = document.getElementById('adminSidebarToggle');
    const topbarToggleBtn = document.getElementById('adminTopbarToggleBtn');
    const backdrop = document.getElementById('adminSidebarBackdrop');
    const container = document.getElementById('adminDashboardContainer');

    try {
      if (localStorage.getItem(SIDEBAR_PREF_KEY) === 'true' && window.innerWidth > 960) {
        document.body.classList.add('admin-sidebar-collapsed');
      }
    } catch (e) {}

    const toggleSidebar = () => {
      if (window.innerWidth <= 960) {
        const isOpen = document.body.classList.toggle('admin-sidebar-mobile-open');
        if (backdrop) backdrop.classList.toggle('active', isOpen);
      } else {
        const collapsed = document.body.classList.toggle('admin-sidebar-collapsed');
        try { localStorage.setItem(SIDEBAR_PREF_KEY, collapsed ? 'true' : 'false'); } catch (e) {}
      }
    };

    if (sidebarToggleBtn) sidebarToggleBtn.addEventListener('click', toggleSidebar);
    if (topbarToggleBtn) topbarToggleBtn.addEventListener('click', toggleSidebar);
    if (backdrop) {
      backdrop.addEventListener('click', () => {
        document.body.classList.remove('admin-sidebar-mobile-open');
        backdrop.classList.remove('active');
      });
    }

    document.querySelectorAll('.admin-nav-btn[data-admin-view]').forEach(btn => {
      btn.addEventListener('click', function() {
        const view = this.getAttribute('data-admin-view') || 'all';
        document.querySelectorAll('.admin-nav-btn[data-admin-view]').forEach(b => b.classList.remove('active'));
        this.classList.add('active');
        if (container) container.setAttribute('data-admin-section', view);
        if (window.innerWidth <= 960) {
          document.body.classList.remove('admin-sidebar-mobile-open');
          if (backdrop) backdrop.classList.remove('active');
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    document.querySelectorAll('[data-jump-view]').forEach(btn => {
      btn.addEventListener('click', function() {
        const view = this.getAttribute('data-jump-view');
        const navBtn = document.querySelector(`.admin-nav-btn[data-admin-view="${view}"]`);
        if (navBtn) navBtn.click();
      });
    });

    document.querySelectorAll('[data-subtab-group][data-subtab-value]').forEach(tabBtn => {
      tabBtn.addEventListener('click', function() {
        const group = this.getAttribute('data-subtab-group');
        const val = this.getAttribute('data-subtab-value');
        document.querySelectorAll(`[data-subtab-group="${group}"]`).forEach(b => b.classList.remove('active'));
        this.classList.add('active');
        if (container) container.setAttribute(`data-${group}-tab`, val);
      });
    });
  }
  initAdminSidebar();

  document.addEventListener('DOMContentLoaded', async function() {
    let isHeadLibrarian = true;
    let verifiedRole = null;
    let verifiedSession = null;
    if (window.CvsuRouteGuard) {
      const sessionData = await window.CvsuRouteGuard.requireSession('admin', '../index.html', SESSION_ADMIN_KEY);
      if (!sessionData) return;
      verifiedSession = sessionData;
      verifiedRole = sessionData.role;
      // Keep cached admin profile fresh with live DB session
      if (sessionData.full_name || sessionData.email) {
        const prev = getAdmin();
        sessionStorage.setItem(SESSION_ADMIN_KEY, JSON.stringify({
          employeeId: sessionData.employee_id || prev.employeeId,
          fullName: sessionData.full_name || prev.fullName,
          email: sessionData.email || prev.email || '',
          role: sessionData.role || prev.role,
          qrLoginToken: sessionData.qrLoginToken || prev.qrLoginToken || ''
        }));
      }
      isHeadLibrarian = ['Head Librarian', 'Library Admin', 'Admin', 'System Administrator'].includes(sessionData.role);
      if (!isHeadLibrarian) {
        const bSql = document.getElementById('backupSqlBtn');
        const bJson = document.getElementById('backupJsonBtn');
        const bRestore = document.getElementById('restoreBackupBtn');
        const staffSec = document.getElementById('staffManagementSection');
        const staffNav = document.getElementById('sidebarStaffItem');
        if (bSql) bSql.style.display = 'none';
        if (bJson) bJson.style.display = 'none';
        if (bRestore) bRestore.style.display = 'none';
        if (staffSec) staffSec.style.display = 'none';
        if (staffNav) staffNav.style.display = 'none';
      }
    }

    // Populate Librarian Account Profile form
    const activeAdmin = getAdmin();
    const profEmpEl = document.getElementById('adminProfEmpId');
    const profRoleEl = document.getElementById('adminProfRole');
    const profNameEl = document.getElementById('adminProfFullName');
    const profEmailEl = document.getElementById('adminProfEmail');
    if (profEmpEl) profEmpEl.value = (verifiedSession && verifiedSession.employee_id) || activeAdmin.employeeId || '';
    if (profRoleEl) profRoleEl.value = (verifiedSession && verifiedSession.role) || activeAdmin.role || '';
    if (profNameEl) profNameEl.value = (verifiedSession && verifiedSession.full_name) || activeAdmin.fullName || '';
    if (profEmailEl) profEmailEl.value = (verifiedSession && verifiedSession.email) || activeAdmin.email || '';

    render();
    if (verifiedRole) {
      applyRoleLabels(verifiedRole);
    }

    // Account QR Pass Modal Controls (Staff & Student)
    const accountQrModal = document.getElementById('accountQrPassModal');
    const closeAccountQrModal = () => accountQrModal?.classList.remove('active');
    document.getElementById('closeAccountQrBtn')?.addEventListener('click', closeAccountQrModal);
    document.getElementById('closeAccountQrFooterBtn')?.addEventListener('click', closeAccountQrModal);
    accountQrModal?.addEventListener('click', (e) => {
      if (e.target === accountQrModal) closeAccountQrModal();
    });

    document.getElementById('downloadAccountQrBtn')?.addEventListener('click', function() {
      if (!activeQrModalContext || !window.CvsuQrPassUtils) return;
      const ok = window.CvsuQrPassUtils.downloadPassPng(
        activeQrModalContext.payload,
        activeQrModalContext.cardOpts,
        activeQrModalContext.filename
      );
      if (ok) showToast('QR Pass PNG downloaded!', 'success');
    });

    document.getElementById('printAccountQrBtn')?.addEventListener('click', function() {
      if (!activeQrModalContext || !window.CvsuQrPassUtils) return;
      const ok = window.CvsuQrPassUtils.printPassCard(
        activeQrModalContext.payload,
        activeQrModalContext.cardOpts
      );
      if (!ok) showToast('Allow popups to print QR Pass.', 'error');
    });

    document.getElementById('regenAccountQrBtn')?.addEventListener('click', async function() {
      if (!activeQrModalContext || activeQrModalContext.kind !== 'staff') return;
      const eng = window.CvsuCirculationEngine;
      if (!eng || !eng.API_BASE) return;
      const btn = this;
      btn.disabled = true;
      try {
        let json;
        if (activeQrModalContext.isSelf) {
          const res = await fetch(`${eng.API_BASE}auth/regenerateQr.php`, {
            method: 'POST',
            credentials: 'same-origin'
          });
          json = await res.json();
          if (res.ok && json.status === 'success') {
            const token = json.data?.qrLoginToken || '';
            const cur = getAdmin();
            cur.qrLoginToken = token;
            sessionStorage.setItem(SESSION_ADMIN_KEY, JSON.stringify(cur));
            if (verifiedSession) verifiedSession.qrLoginToken = token;
            activeQrModalContext.record.qrLoginToken = token;
            openAccountQrPassModal('staff', activeQrModalContext.record, { isSelf: true });
          }
        } else {
          const res = await fetch(`${eng.API_BASE}staff/manage.php`, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'regenerate_qr', id: Number(activeQrModalContext.record.id) })
          });
          json = await res.json();
          if (res.ok && json.status === 'success' && json.data) {
            openAccountQrPassModal('staff', json.data);
            await loadStaffAccounts();
          }
        }
        showToast(json?.message || 'Staff QR updated.', json?.status === 'success' ? 'success' : 'error');
      } catch (err) {
        showToast('Network error while regenerating QR Pass.', 'error');
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById('openMyStaffQrBtn')?.addEventListener('click', function() {
      const adm = getAdmin();
      const selfRecord = {
        id: verifiedSession?.user_id || adm.id || 0,
        employeeId: verifiedSession?.employee_id || adm.employeeId,
        fullName: verifiedSession?.full_name || adm.fullName,
        role: verifiedSession?.role || adm.role,
        status: verifiedSession?.status || 'active',
        qrLoginToken: verifiedSession?.qrLoginToken || adm.qrLoginToken || ''
      };
      if (!selfRecord.qrLoginToken) {
        showToast('Sign in via active server to load your Staff QR Pass.', 'error');
        return;
      }
      openAccountQrPassModal('staff', selfRecord, { isSelf: true });
    });
    const bookSearchInp = document.getElementById('adminBookSearchInput');
    const bookCatSel = document.getElementById('adminBookCategoryFilter');
    const bookAvailSel = document.getElementById('adminBookAvailFilter');
    const clearBookSearchBtn = document.getElementById('clearBookSearchBtn');
    if (bookSearchInp) bookSearchInp.addEventListener('input', render);
    if (bookCatSel) bookCatSel.addEventListener('change', render);
    if (bookAvailSel) bookAvailSel.addEventListener('change', render);
    if (clearBookSearchBtn) {
      clearBookSearchBtn.addEventListener('click', () => {
        if (bookSearchInp) bookSearchInp.value = '';
        if (bookCatSel) bookCatSel.value = '';
        if (bookAvailSel) bookAvailSel.value = 'all';
        render();
      });
    }

    const syncOffBtn = document.getElementById('adminSyncOfflineBtn');
    const runOfflineSync = async () => {
      const eng = window.CvsuCirculationEngine;
      if (!eng || typeof eng.flushOfflineQueue !== 'function') return;
      const res = await eng.flushOfflineQueue();
      if (res && res.synced > 0) {
        showToast(`Synced ${res.synced} queued offline transaction(s) to MySQL.`, 'success');
        render();
      }
    };
    if (syncOffBtn) syncOffBtn.addEventListener('click', runOfflineSync);
    window.addEventListener('online', runOfflineSync);

    if (window.CvsuCirculationEngine) {
      if (typeof window.CvsuCirculationEngine.flushOfflineQueue === 'function') {
        window.CvsuCirculationEngine.flushOfflineQueue().then(syncRes => {
          if (syncRes && syncRes.synced > 0) {
            showToast(`Auto-synced ${syncRes.synced} offline transaction(s).`, 'success');
          }
        });
      }
      window.CvsuCirculationEngine.syncFromServer({ includeArchived: true }).then(res => {
        if (res && res.ok) render();
      });
      loadStudents();
    }
    initReportsAndCsv();
    initDeskServiceLogs();
    initSystemAdminTools();
    initReservationsAndStaff(isHeadLibrarian);
    initInventoryAndLogs();
    initNotificationsAdmin();

    // Auto-sync Patron Type & Course in Borrower Registration
    const regPatronEl = document.getElementById('regStudentPatronType');
    const regCourseEl = document.getElementById('regStudentCourse');
    regPatronEl?.addEventListener('change', function() {
      if (!regCourseEl) return;
      if (['faculty', 'staff', 'visitor'].includes(this.value)) {
        regCourseEl.value = 'Faculty / Staff / Visitor';
      } else if (this.value === 'grad_school') {
        regCourseEl.value = 'Graduate School';
      } else if (['Graduate School', 'Faculty / Staff / Visitor'].includes(regCourseEl.value)) {
        regCourseEl.value = 'BS Information Technology';
      }
    });
    regCourseEl?.addEventListener('change', function() {
      if (!regPatronEl) return;
      if (this.value === 'Graduate School') regPatronEl.value = 'grad_school';
      else if (this.value !== 'Faculty / Staff / Visitor') regPatronEl.value = 'student';
    });

    // Sync Special Collection selection -> Room Use Only checkbox convenience
    const newColSel = document.getElementById('newBookCollectionType');
    const newRoomChk = document.getElementById('newBookRoomUse');
    newColSel?.addEventListener('change', function() {
      if (newRoomChk && (this.value === 'special_collection' || this.value === 'periodical')) {
        newRoomChk.checked = true;
      }
    });

    // Librarian Self-Service Profile Update Handler
    const adminProfileForm = document.getElementById('adminProfileForm');
    if (adminProfileForm) {
      adminProfileForm.addEventListener('submit', async function(e) {
        e.preventDefault();
        const engine = window.CvsuCirculationEngine;
        if (!engine || !engine.API_BASE) {
          showToast('Updating profile requires active server connection.', 'error');
          return;
        }
        const fullName = document.getElementById('adminProfFullName')?.value.trim() || '';
        const email = document.getElementById('adminProfEmail')?.value.trim() || '';
        const btn = document.getElementById('adminSaveProfileBtn');
        const origText = btn ? btn.textContent : '';
        if (btn) {
          btn.disabled = true;
          btn.textContent = 'Saving...';
        }
        try {
          const res = await engine.updateAdminProfileRemote({ fullName, email });
          if (!res.ok) {
            showToast(res.message || 'Could not update profile.', 'error');
            return;
          }
          const updated = res.data || {};
          const prev = getAdmin();
          sessionStorage.setItem(SESSION_ADMIN_KEY, JSON.stringify({
            employeeId: updated.employeeId || prev.employeeId,
            fullName: updated.fullName || fullName,
            email: updated.email || email,
            role: updated.role || prev.role
          }));
          render();
          showToast(res.message || 'Profile updated successfully.', 'success');
        } finally {
          if (btn) {
            btn.disabled = false;
            btn.textContent = origText;
          }
        }
      });
    }

    const adminPwdForm = document.getElementById('adminChangePasswordForm');
    if (adminPwdForm) {
      adminPwdForm.addEventListener('submit', async function(e) {
        e.preventDefault();
        const engine = window.CvsuCirculationEngine;
        if (!engine || !engine.API_BASE) {
          showToast('Changing password requires active server connection.', 'error');
          return;
        }
        const currentPassword = document.getElementById('adminCurPassword')?.value || '';
        const newPassword = document.getElementById('adminNewPassword')?.value || '';
        const confirmPassword = document.getElementById('adminConfirmPassword')?.value || '';
        if (newPassword.length < 8) {
          showToast('New password must be at least 8 characters.', 'error');
          return;
        }
        if (newPassword !== confirmPassword) {
          showToast('New password and confirmation do not match.', 'error');
          return;
        }
        const btn = document.getElementById('adminChangePasswordBtn');
        const origText = btn ? btn.textContent : '';
        if (btn) {
          btn.disabled = true;
          btn.textContent = 'Updating...';
        }
        try {
          const res = await fetch(`${engine.API_BASE}auth/changePassword.php`, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ currentPassword, newPassword, confirmPassword })
          });
          const json = await res.json();
          if (!res.ok || json.status !== 'success') {
            showToast(json.message || 'Could not update password.', 'error');
            return;
          }
          adminPwdForm.reset();
          showToast(json.message || 'Password updated successfully.', 'success');
        } catch (err) {
          showToast('Network error while updating password.', 'error');
        } finally {
          if (btn) {
            btn.disabled = false;
            btn.textContent = origText;
          }
        }
      });
    }
  });

  function initReservationsAndStaff(isHeadLibrarian) {
    const engine = window.CvsuCirculationEngine;
    if (!engine || !engine.API_BASE) return;
    const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

    async function loadReservations() {
      const tbody = document.getElementById('adminReservationsTbody');
      if (!tbody) return;
      try {
        const res = await fetch(`${engine.API_BASE}books/reservations.php`, { credentials: 'same-origin' });
        const json = await res.json();
        if (json.status !== 'success') return;
        if (!json.data || json.data.length === 0) {
          tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:#94a3b8;padding:16px;">No book reservations in queue.</td></tr>';
          return;
        }
        tbody.innerHTML = json.data.map(r => {
          const canAct = r.status === 'pending' || r.status === 'ready_for_pickup';
          return `
            <tr>
              <td><strong style="font-family:monospace;">${esc(r.student_number)}</strong><div style="font-size:11px;color:#64748b;">${esc(r.full_name)}</div></td>
              <td><strong>${esc(r.title)}</strong><div style="font-size:11px;color:#64748b;">${esc(r.book_code)} · ${esc(r.call_number)}</div></td>
              <td><strong>${Number(r.available_copies)}</strong> / ${Number(r.total_copies)}</td>
              <td><span class="badge-status">${esc(r.status.replace(/_/g, ' '))}</span></td>
              <td style="font-size:11.5px;color:#64748b;">${esc(r.created_at)}</td>
              <td>
                <div style="display:flex;gap:5px;flex-wrap:wrap;">
                  ${r.status === 'pending' ? `<button type="button" class="btn-tbl-sm btn-res-action" data-id="${Number(r.id)}" data-action="mark_ready" style="color:#0284c7;">Mark Ready</button>` : ''}
                  ${canAct ? `<button type="button" class="btn-tbl-sm btn-res-action" data-id="${Number(r.id)}" data-action="fulfill" style="color:#16a34a;">Fulfill</button>` : ''}
                  ${canAct ? `<button type="button" class="btn-tbl-sm btn-res-action" data-id="${Number(r.id)}" data-action="cancel" style="color:#dc2626;">Cancel</button>` : '<span style="color:#94a3b8;font-size:11px;">Closed</span>'}
                </div>
              </td>
            </tr>
          `;
        }).join('');

        tbody.querySelectorAll('.btn-res-action').forEach(btn => {
          btn.addEventListener('click', async function() {
            const id = Number(this.getAttribute('data-id'));
            const action = this.getAttribute('data-action');
            const upd = await fetch(`${engine.API_BASE}books/reservations.php`, {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id, action })
            });
            const updJson = await upd.json();
            showToast(updJson.message || 'Reservation updated.', updJson.status === 'success' ? 'success' : 'error');
            await loadReservations();
          });
        });
      } catch (e) {}
    }

    async function loadStaffAccounts() {
      if (!isHeadLibrarian) return;
      const tbody = document.getElementById('adminStaffTbody');
      if (!tbody) return;
      try {
        const res = await fetch(`${engine.API_BASE}staff/manage.php`, { credentials: 'same-origin' });
        const json = await res.json();
        if (json.status !== 'success') return;
        cachedStaffList = json.data || [];
        const roleOpts = ['Head Librarian', 'Circulation Desk Officer'];
        tbody.innerHTML = cachedStaffList.map(st => {
          const rowRoles = roleOpts.includes(st.role) ? roleOpts : [...roleOpts, st.role];
          return `
          <tr data-staff-id="${Number(st.id)}">
            <td><strong style="font-family:monospace;">${esc(st.employee_id)}</strong></td>
            <td><strong>${esc(st.full_name)}</strong><div style="font-size:11px;color:#64748b;">${esc(st.email)}</div></td>
            <td>
              <select class="form-control staff-role-sel" style="padding:4px 8px;font-size:12px;background:#fff;">
                ${rowRoles.map(ro => `<option value="${esc(ro)}" ${st.role === ro ? 'selected' : ''}>${esc(ro)}</option>`).join('')}
              </select>
            </td>
            <td>
              <select class="form-control staff-status-sel" style="padding:4px 8px;font-size:12px;background:#fff;">
                <option value="active" ${st.status === 'active' ? 'selected' : ''}>active</option>
                <option value="inactive" ${st.status === 'inactive' ? 'selected' : ''}>inactive</option>
              </select>
            </td>
            <td>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button type="button" class="btn-tbl-sm btn-staff-qr btn-qr-accent" data-id="${Number(st.id)}">QR Pass</button>
                <button type="button" class="btn-tbl-sm btn-save-staff" data-id="${Number(st.id)}" style="color:#16a34a;">Save</button>
                <button type="button" class="btn-tbl-sm btn-reset-staff-pwd" data-id="${Number(st.id)}" data-emp="${esc(st.employee_id)}" style="color:#0284c7;border-color:#bae6fd;">Reset Pwd</button>
                <button type="button" class="btn-tbl-sm btn-del-staff" data-id="${Number(st.id)}" style="color:#dc2626;border-color:#fecaca;">Remove</button>
              </div>
            </td>
          </tr>
        `;
        }).join('');

        tbody.querySelectorAll('.btn-staff-qr').forEach(btn => {
          btn.addEventListener('click', function() {
            const id = Number(this.getAttribute('data-id'));
            const st = cachedStaffList.find(x => Number(x.id) === id);
            if (st) openAccountQrPassModal('staff', st);
          });
        });

        tbody.querySelectorAll('.btn-save-staff').forEach(btn => {
          btn.addEventListener('click', async function() {
            const row = this.closest('tr');
            const id = Number(this.getAttribute('data-id'));
            const role = row.querySelector('.staff-role-sel').value;
            const status = row.querySelector('.staff-status-sel').value;
            const r = await fetch(`${engine.API_BASE}staff/manage.php`, {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'update', id, role, status })
            });
            const j = await r.json();
            showToast(j.message || 'Staff updated.', j.status === 'success' ? 'success' : 'error');
            await loadStaffAccounts();
          });
        });

        const resetPwdModal = document.getElementById('resetStaffPwdModal');
        const resetPwdIdInput = document.getElementById('resetStaffPwdTargetId');
        const resetPwdEmpLabel = document.getElementById('resetStaffPwdEmpLabel');
        const resetPwdInput = document.getElementById('resetStaffPwdInput');

        tbody.querySelectorAll('.btn-reset-staff-pwd').forEach(btn => {
          btn.addEventListener('click', function() {
            const id = Number(this.getAttribute('data-id'));
            const emp = this.getAttribute('data-emp') || 'staff';
            if (resetPwdIdInput) resetPwdIdInput.value = String(id);
            if (resetPwdEmpLabel) resetPwdEmpLabel.textContent = emp;
            if (resetPwdInput) resetPwdInput.value = '';
            if (resetPwdModal) resetPwdModal.classList.add('active');
          });
        });

        tbody.querySelectorAll('.btn-del-staff').forEach(btn => {
          btn.addEventListener('click', async function() {
            const id = Number(this.getAttribute('data-id'));
            const confirmed = await askConfirmation(
              'Remove Staff Account',
              'Remove this staff account? They will no longer be able to sign in.',
              'Remove Staff'
            );
            if (!confirmed) return;
            const r = await fetch(`${engine.API_BASE}staff/manage.php`, {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'delete', id })
            });
            const j = await r.json();
            showToast(j.message || 'Removed.', j.status === 'success' ? 'success' : 'error');
            await loadStaffAccounts();
          });
        });
      } catch (e) {}
    }

    document.getElementById('refreshReservationsBtn')?.addEventListener('click', loadReservations);
    document.getElementById('refreshStaffBtn')?.addEventListener('click', loadStaffAccounts);

    // Register New Staff Modal (Head Librarian)
    const registerStaffModal = document.getElementById('registerStaffModal');
    const registerStaffForm = document.getElementById('registerStaffForm');
    const openRegisterStaffBtn = document.getElementById('openRegisterStaffBtn');
    const closeRegisterStaffBtn = document.getElementById('closeRegisterStaffBtn');
    const cancelRegisterStaffBtn = document.getElementById('cancelRegisterStaffBtn');
    const closeRegisterStaffModal = () => {
      if (registerStaffModal) registerStaffModal.classList.remove('active');
    };
    if (openRegisterStaffBtn && registerStaffModal) {
      openRegisterStaffBtn.addEventListener('click', () => {
        if (registerStaffForm) registerStaffForm.reset();
        registerStaffModal.classList.add('active');
      });
    }
    if (closeRegisterStaffBtn) closeRegisterStaffBtn.addEventListener('click', closeRegisterStaffModal);
    if (cancelRegisterStaffBtn) cancelRegisterStaffBtn.addEventListener('click', closeRegisterStaffModal);
    if (registerStaffModal) {
      registerStaffModal.addEventListener('click', (e) => {
        if (e.target === registerStaffModal) closeRegisterStaffModal();
      });
    }

    if (registerStaffForm) {
      registerStaffForm.addEventListener('submit', async function(e) {
        e.preventDefault();
        const employeeId = (document.getElementById('staffRegEmpId')?.value || '').trim();
        const fullName = (document.getElementById('staffRegName')?.value || '').trim();
        const email = (document.getElementById('staffRegEmail')?.value || '').trim();
        const role = document.getElementById('staffRegRole')?.value || 'Circulation Desk Officer';
        const password = document.getElementById('staffRegPassword')?.value || '';
        const confirmPassword = document.getElementById('staffRegConfirmPassword')?.value || '';

        if (!employeeId || !fullName || !email) {
          showToast('Please fill in Employee ID, Full Name, and Email.', 'error');
          return;
        }
        if (password.length < 8) {
          showToast('Password must be at least 8 characters long.', 'error');
          return;
        }
        if (password !== confirmPassword) {
          showToast('Passwords do not match.', 'error');
          return;
        }

        const submitBtn = document.getElementById('submitRegisterStaffBtn');
        const origText = submitBtn ? submitBtn.textContent : 'Create Staff Account';
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.textContent = 'Creating...';
        }
        try {
          const res = await fetch(`${engine.API_BASE}auth/adminRegister.php`, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ employeeId, fullName, email, role, password, confirmPassword })
          });
          const json = await res.json();
          if (json.status !== 'success') {
            showToast(json.message || 'Could not register staff account.', 'error');
            return;
          }
          showToast(json.message || 'Staff account created and activated!', 'success');
          registerStaffForm.reset();
          closeRegisterStaffModal();
          await loadStaffAccounts();
          if (json.data) {
            openAccountQrPassModal('staff', {
              ...json.data,
              qr_login_token: json.data.qrLoginToken || ''
            });
          }
        } catch (err) {
          showToast('Network error while creating staff account.', 'error');
        } finally {
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = origText;
          }
        }
      });
    }

    // Reset Staff Password Modal Handlers
    const resetPwdModalEl = document.getElementById('resetStaffPwdModal');
    const resetPwdFormEl = document.getElementById('resetStaffPwdForm');
    const closeResetPwdModal = () => {
      if (resetPwdModalEl) resetPwdModalEl.classList.remove('active');
    };
    document.getElementById('closeResetStaffPwdBtn')?.addEventListener('click', closeResetPwdModal);
    document.getElementById('cancelResetStaffPwdBtn')?.addEventListener('click', closeResetPwdModal);
    if (resetPwdModalEl) {
      resetPwdModalEl.addEventListener('click', (e) => {
        if (e.target === resetPwdModalEl) closeResetPwdModal();
      });
    }
    if (resetPwdFormEl) {
      resetPwdFormEl.addEventListener('submit', async function(e) {
        e.preventDefault();
        const id = Number(document.getElementById('resetStaffPwdTargetId')?.value || 0);
        const newPassword = document.getElementById('resetStaffPwdInput')?.value || '';
        if (id <= 0 || newPassword.length < 8) {
          showToast('Temporary password must be at least 8 characters long.', 'error');
          return;
        }
        const r = await fetch(`${engine.API_BASE}staff/manage.php`, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'reset_password', id, newPassword })
        });
        const j = await r.json();
        showToast(j.message || 'Password reset.', r.ok && j.status === 'success' ? 'success' : 'error');
        if (r.ok && j.status === 'success') {
          resetPwdFormEl.reset();
          closeResetPwdModal();
        }
      });
    }

    loadReservations();
    loadStaffAccounts();
  }

  function initSystemAdminTools() {
    const engine = window.CvsuCirculationEngine;
    const holidaysTbody = document.getElementById('adminHolidaysTbody');
    const auditTbody = document.getElementById('adminAuditTbody');
    const auditFilter = document.getElementById('auditFilterSelect');
    if (!engine || !engine.API_BASE) return;

    async function loadHolidays() {
      const res = await fetch(`${engine.API_BASE}holidays/manage.php`, { credentials: 'same-origin' });
      const json = await res.json();
      if (json.status !== 'success' || !holidaysTbody) return;
      if (json.data.length === 0) {
        holidaysTbody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:#94a3b8;padding:14px;">No holidays configured.</td></tr>';
        return;
      }
      holidaysTbody.innerHTML = json.data.map(h => `
        <tr>
          <td><strong style="font-family:monospace;">${escHtml(h.holiday_date)}</strong></td>
          <td>${escHtml(h.description)}</td>
          <td><span style="font-size:11px;color:#475569;">${escHtml(h.holiday_type)}</span></td>
          <td><button type="button" class="btn-tbl-sm btn-del-holiday" data-id="${Number(h.id)}" style="color:#dc2626;border-color:#fecaca;">Remove</button></td>
        </tr>
      `).join('');

      holidaysTbody.querySelectorAll('.btn-del-holiday').forEach(btn => {
        btn.addEventListener('click', async function() {
          const id = Number(this.getAttribute('data-id'));
          const delRes = await fetch(`${engine.API_BASE}holidays/manage.php`, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'delete', id })
          });
          const delJson = await delRes.json();
          showToast(delJson.message, delJson.status === 'success' ? 'success' : 'error');
          if (delJson.status === 'success') {
            await engine.syncFromServer();
            await loadHolidays();
          }
        });
      });
    }

    let cachedAuditRows = [];
    async function loadAuditLogs() {
      const actionType = auditFilter ? auditFilter.value : '';
      const qs = actionType ? `?action_type=${encodeURIComponent(actionType)}` : '';
      const res = await fetch(`${engine.API_BASE}audit/list.php${qs}`, { credentials: 'same-origin' });
      const json = await res.json();
      if (json.status !== 'success' || !auditTbody) return;
      cachedAuditRows = json.data;
      if (json.data.length === 0) {
        auditTbody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:#94a3b8;padding:14px;">No audit logs found.</td></tr>';
        return;
      }
      auditTbody.innerHTML = json.data.map(a => `
        <tr>
          <td><code style="font-size:11px;">${escHtml(a.action_type)}</code></td>
          <td><strong>${escHtml(a.student_number)}</strong></td>
          <td><strong>${escHtml(a.book_title)}</strong><div style="font-size:11px;color:#64748b;">${escHtml(a.details || '')}</div></td>
          <td style="font-size:11px;color:#64748b;white-space:nowrap;">${escHtml(a.created_at)}</td>
        </tr>
      `).join('');
    }

    const holidayForm = document.getElementById('addHolidayForm');
    if (holidayForm) {
      holidayForm.addEventListener('submit', async function(e) {
        e.preventDefault();
        const res = await fetch(`${engine.API_BASE}holidays/manage.php`, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'add',
            holiday_date: document.getElementById('holidayDateInput').value,
            description: document.getElementById('holidayDescInput').value.trim(),
            holiday_type: document.getElementById('holidayTypeSelect').value
          })
        });
        const json = await res.json();
        showToast(json.message, json.status === 'success' ? 'success' : 'error');
        if (json.status === 'success') {
          holidayForm.reset();
          await engine.syncFromServer();
          await loadHolidays();
        }
      });
    }

    if (auditFilter) {
      auditFilter.addEventListener('change', loadAuditLogs);
    }

    document.getElementById('printAuditBtn').addEventListener('click', function() {
      const win = window.open('', '_blank', 'width=920,height=700');
      if (!win) {
        showToast('Allow popups to print audit log.', 'error');
        return;
      }
      const rowsHtml = cachedAuditRows.map(a => `<tr><td>${a.action_type}</td><td>${a.student_number}</td><td>${a.book_title}</td><td>${a.details || ''}</td><td>${a.created_at}</td></tr>`).join('');
      win.document.write(`<!DOCTYPE html><html><head><title>Circulation Audit Log</title></head><body style="font-family:Arial,sans-serif;padding:24px;">
        <h2 style="margin:0 0 4px 0;color:#065f46;">CvSU Imus Library - Circulation &amp; Staff Audit Log</h2>
        <p style="margin:0 0 14px 0;color:#475569;font-size:12.5px;">Printed on ${new Date().toLocaleString()}</p>
        <table border="1" cellspacing="0" cellpadding="6" style="width:100%;border-collapse:collapse;font-size:12px;">
          <thead><tr style="background:#f1f5f9;"><th>Action</th><th>Student No.</th><th>Book Title</th><th>Details</th><th>Timestamp</th></tr></thead>
          <tbody>${rowsHtml || '<tr><td colspan="5" align="center">No logs</td></tr>'}</tbody>
        </table>
      </body></html>`);
      win.document.close();
      win.focus();
      win.print();
    });

    document.getElementById('backupSqlBtn').addEventListener('click', function() {
      window.location.href = `${engine.API_BASE}system/backup.php?format=sql`;
      showToast('Downloading full SQL database backup...', 'success');
    });

    document.getElementById('backupJsonBtn').addEventListener('click', function() {
      window.location.href = `${engine.API_BASE}system/backup.php?format=json`;
      showToast('Downloading JSON database backup...', 'success');
    });

    let pendingRestoreFile = null;
    const restoreFileInput = document.getElementById('restoreBackupFile');
    const restoreModal = document.getElementById('restoreConfirmModal');
    const restoreSummaryEl = document.getElementById('restorePreviewSummary');
    const confirmRestoreBtn = document.getElementById('confirmRestoreBtn');

    function closeRestoreModal() {
      if (restoreModal) restoreModal.classList.remove('active');
      pendingRestoreFile = null;
      if (restoreFileInput) restoreFileInput.value = '';
    }

    const closeRestoreModalBtn = document.getElementById('closeRestoreModalBtn');
    const cancelRestoreBtn = document.getElementById('cancelRestoreBtn');
    if (closeRestoreModalBtn) closeRestoreModalBtn.addEventListener('click', closeRestoreModal);
    if (cancelRestoreBtn) cancelRestoreBtn.addEventListener('click', closeRestoreModal);
    if (restoreModal) {
      restoreModal.addEventListener('click', function(e) {
        if (e.target === restoreModal) closeRestoreModal();
      });
    }

    if (restoreFileInput) {
      restoreFileInput.addEventListener('change', async function() {
        const file = this.files && this.files[0];
        if (!file) return;
        try {
          const text = await file.text();
          const parsed = JSON.parse(text);
          if (!parsed || typeof parsed.tables !== 'object' || Array.isArray(parsed.tables)) {
            showToast('Invalid JSON backup file: missing "tables" object.', 'error');
            this.value = '';
            return;
          }
          const tableNames = Object.keys(parsed.tables);
          if (tableNames.length === 0) {
            showToast('Backup file contains no tables to restore.', 'error');
            this.value = '';
            return;
          }
          const escRestore = (v) => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
          let totalRows = 0;
          const breakdownHtml = tableNames.map(t => {
            const count = Array.isArray(parsed.tables[t]) ? parsed.tables[t].length : 0;
            totalRows += count;
            return `<li><code>${escRestore(t)}</code>: <strong>${count}</strong> row(s)</li>`;
          }).join('');
          if (restoreSummaryEl) {
            restoreSummaryEl.innerHTML = `
              <div><strong>File:</strong> ${escRestore(file.name)}</div>
              <div><strong>Exported At:</strong> ${escRestore(parsed.exported_at || 'Unknown')}</div>
              <div><strong>Total Rows:</strong> ${totalRows}</div>
              <ul style="margin: 8px 0 0 18px; padding: 0;">${breakdownHtml}</ul>
            `;
          }
          pendingRestoreFile = file;
          if (restoreModal) restoreModal.classList.add('active');
        } catch (err) {
          showToast('Could not parse JSON backup file.', 'error');
          this.value = '';
        }
      });
    }

    if (confirmRestoreBtn) {
      confirmRestoreBtn.addEventListener('click', async function() {
        if (!pendingRestoreFile) return;
        const origText = confirmRestoreBtn.textContent;
        confirmRestoreBtn.disabled = true;
        confirmRestoreBtn.textContent = 'Restoring...';
        try {
          const formData = new FormData();
          formData.append('backup_file', pendingRestoreFile);
          const res = await fetch(`${engine.API_BASE}system/restore.php`, {
            method: 'POST',
            credentials: 'same-origin',
            body: formData
          });
          const json = await res.json();
          if (!res.ok || json.status !== 'success') {
            showToast(json.message || 'Database restore failed.', 'error');
            return;
          }
          showToast(json.message, 'success');
          closeRestoreModal();
          await engine.syncFromServer();
          render();
          await loadStudents();
          await loadHolidays();
          await loadAuditLogs();
        } catch (err) {
          showToast('Network error while restoring backup.', 'error');
        } finally {
          confirmRestoreBtn.disabled = false;
          confirmRestoreBtn.textContent = origText;
        }
      });
    }

    loadHolidays();
    loadAuditLogs();
  }

  function initReportsAndCsv() {
    const typeEl = document.getElementById('reportTypeSelect');
    const breakdownEl = document.getElementById('reportBreakdownSelect');
    const breakdownGroup = document.getElementById('reportBreakdownGroup');
    const yearEl = document.getElementById('reportYearInput');
    const yearGroup = document.getElementById('reportYearGroup');
    const dateEl = document.getElementById('reportDateInput');
    const monthEl = document.getElementById('reportMonthInput');
    const fromEl = document.getElementById('reportFromInput');
    const toEl = document.getElementById('reportToInput');
    const studentEl = document.getElementById('reportStudentInput');
    const dateGroup = document.getElementById('reportDateGroup');
    const monthGroup = document.getElementById('reportMonthGroup');
    const fromGroup = document.getElementById('reportFromGroup');
    const toGroup = document.getElementById('reportToGroup');
    const studentGroup = document.getElementById('reportStudentGroup');
    const sigBar = document.getElementById('reportSignatoriesBar');
    const prepNameEl = document.getElementById('reportPreparedByName');
    const prepTitleEl = document.getElementById('reportPreparedByTitle');
    const certNameEl = document.getElementById('reportCertifiedByName');
    const certTitleEl = document.getElementById('reportCertifiedByTitle');
    const cvsuPreviewWrap = document.getElementById('cvsuOfficialPreviewWrap');
    const genericTableWrap = document.getElementById('genericReportTableWrap');
    const thead = document.getElementById('reportPreviewThead');
    const tbody = document.getElementById('reportPreviewTbody');
    const metaBanner = document.getElementById('reportMetaBanner');
    if (!typeEl || !dateEl || !monthEl) return;

    const now = new Date();
    const pad2 = n => String(n).padStart(2, '0');
    const todayIso = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
    const monthStartIso = todayIso.slice(0, 7) + '-01';
    dateEl.value = todayIso;
    monthEl.value = todayIso.slice(0, 7);
    if (yearEl) yearEl.value = String(now.getFullYear());
    if (fromEl) fromEl.value = monthStartIso;
    if (toEl) toEl.value = todayIso;

    const activeAdmin = getAdmin();
    if (prepNameEl && !prepNameEl.value) prepNameEl.value = activeAdmin.fullName || 'Library Staff';
    if (prepTitleEl && (!prepTitleEl.value || prepTitleEl.value === 'Library Staff')) {
      prepTitleEl.value = activeAdmin.role || 'Library Staff';
    }

    const cvsuModeMap = {
      cvsu_book_borrowing: [
        { value: 'summary', label: 'SUMMARY' },
        { value: 'course', label: 'According to COURSE' },
        { value: 'lcc', label: 'According to LCC' },
        { value: 'time', label: 'According to TIME' }
      ],
      cvsu_book_returning: [
        { value: 'course', label: 'According to COURSE' },
        { value: 'summary', label: 'SUMMARY' }
      ],
      cvsu_inside_reading_books: [
        { value: 'summary', label: 'SUMMARY' },
        { value: 'course', label: 'According to COURSE' },
        { value: 'lcc', label: 'According to LCC' },
        { value: 'time', label: 'According to TIME' }
      ],
      cvsu_inside_reading_special: [
        { value: 'summary', label: 'SUMMARY' },
        { value: 'course', label: 'According to COURSE' },
        { value: 'time', label: 'According to TIME' }
      ],
      cvsu_elibrary_usage: [
        { value: 'summary', label: 'SUMMARY' },
        { value: 'course', label: 'According to COURSE' },
        { value: 'time', label: 'According to TIME' }
      ],
      cvsu_periodical_usage: [
        { value: 'course', label: 'According to COURSE' },
        { value: 'summary', label: 'SUMMARY' }
      ],
      cvsu_library_referral: [
        { value: 'course', label: 'According to COURSE' },
        { value: 'summary', label: 'SUMMARY' }
      ],
      cvsu_school_id_validation: [
        { value: 'summary', label: 'SUMMARY' },
        { value: 'course', label: 'According to COURSE' }
      ],
      cvsu_library_card: [
        { value: 'course', label: 'According to COURSE' },
        { value: 'summary', label: 'SUMMARY' }
      ],
      cvsu_library_login: []
    };

    let lastReport = null;

    function toggleFilterInputs() {
      const t = typeEl.value;
      const isCvsu = t.startsWith('cvsu_');
      const isYearlyLogin = t === 'cvsu_library_login';
      const isMonthly = (isCvsu && !isYearlyLogin) || t === 'monthly_transactions';
      const needsDate = t === 'daily_borrowing' || t === 'daily_return' || t === 'overdue_books';
      const needsRange = t === 'date_range_transactions' || t === 'borrower_history';
      const needsStudent = t === 'borrower_history';

      const modes = cvsuModeMap[t] || [];
      if (breakdownGroup && breakdownEl) {
        if (isCvsu && modes.length > 0) {
          const prev = breakdownEl.value;
          breakdownEl.innerHTML = modes.map(m => `<option value="${escHtml(m.value)}">${escHtml(m.label)}</option>`).join('');
          if (modes.some(m => m.value === prev)) breakdownEl.value = prev;
          breakdownGroup.style.display = 'block';
        } else {
          breakdownGroup.style.display = 'none';
        }
      }
      if (yearGroup) yearGroup.style.display = isYearlyLogin ? 'block' : 'none';
      if (dateGroup) dateGroup.style.display = needsDate ? 'block' : 'none';
      if (monthGroup) monthGroup.style.display = isMonthly ? 'block' : 'none';
      if (fromGroup) fromGroup.style.display = needsRange ? 'block' : 'none';
      if (toGroup) toGroup.style.display = needsRange ? 'block' : 'none';
      if (studentGroup) studentGroup.style.display = needsStudent ? 'block' : 'none';
      if (sigBar) sigBar.style.display = isCvsu ? 'grid' : 'none';
    }
    typeEl.addEventListener('change', toggleFilterInputs);
    toggleFilterInputs();

    function getLogoUrl() {
      return new URL('../assets/images/logo.svg', window.location.href).href;
    }

    function buildCvsuSignatoriesHtml() {
      const prepName = (prepNameEl?.value || activeAdmin.fullName || 'LIBRARY STAFF').trim();
      const prepTitle = (prepTitleEl?.value || activeAdmin.role || 'Library Staff').trim();
      const certName = (certNameEl?.value || 'MARVIE JOY R. SOSTINO, RL').trim();
      const certTitle = (certTitleEl?.value || 'Campus Librarian').trim();
      return `
        <div class="cvsu-official-signatories">
          <div>
            <div class="cvsu-sign-label">Prepared by:</div>
            <div class="cvsu-sign-name">${escHtml(prepName)}</div>
            <div class="cvsu-sign-title">${escHtml(prepTitle)}</div>
          </div>
          <div>
            <div class="cvsu-sign-label">Certified by:</div>
            <div class="cvsu-sign-name">${escHtml(certName)}</div>
            <div class="cvsu-sign-title">${escHtml(certTitle)}</div>
          </div>
        </div>
      `;
    }

    function buildCvsuHeaderHtml(sheet) {
      const logoSrc = getLogoUrl();
      return `
        <div class="cvsu-official-header">
          <img src="${escHtml(logoSrc)}" alt="CvSU Logo">
          <div class="cvsu-official-header-text">
            <div>Republic of the Philippines</div>
            <div class="univ-name">CAVITE STATE UNIVERSITY</div>
            <div class="campus-name">Imus Campus</div>
            <div>Cavite Civic Center, Palico IV, Imus, Cavite</div>
            <div>(046) 471-6770; www.cvsu.edu.ph</div>
            <div class="office-name">CAMPUS LIBRARY</div>
          </div>
        </div>
        <div class="cvsu-official-title-block">
          <h4>${escHtml(sheet.reportTitle)}</h4>
          ${sheet.reportSubtitle ? `<div class="sub-title">${escHtml(sheet.reportSubtitle)}</div>` : ''}
        </div>
        ${sheet.periodLabel ? `<div class="cvsu-official-period">${escHtml(sheet.periodLabel)} <span>${escHtml(sheet.periodValue || '')}</span></div>` : ''}
      `;
    }

    function buildCvsuOfficialSheetHtml(sheet) {
      const headerHtml = buildCvsuHeaderHtml(sheet);
      const sigHtml = buildCvsuSignatoriesHtml();
      let bodyHtml = '';

      if (sheet.layout === 'course') {
        const courses = sheet.courses || [];
        const patrons = sheet.patrons || [];
        const firstCol = sheet.firstColLabel || 'DATE';
        const patronLabels = {
          FACULTY: 'FACULTY',
          STAFF: 'STAFF',
          VISITORS: 'VISITORS',
          'GRAD.SCHOOL': 'Grad.<br>School'
        };
        bodyHtml = `
          <table class="cvsu-grid-table">
            <thead>
              <tr class="hdr-yellow">
                <th rowspan="2">${escHtml(firstCol)}</th>
                <th colspan="${courses.length}">COURSE</th>
                ${patrons.map(p => `<th rowspan="2">${patronLabels[p] || escHtml(p)}</th>`).join('')}
                <th rowspan="2">TOTAL</th>
              </tr>
              <tr class="hdr-cyan">
                ${courses.map(c => `<th>${escHtml(c)}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${(sheet.dateRows || []).map(row => `
                <tr>
                  <td class="date-cell">${escHtml(row.label)}</td>
                  ${courses.map(c => `<td>${row.counts[c] ? Number(row.counts[c]) : ''}</td>`).join('')}
                  ${patrons.map(p => `<td>${row.counts[p] ? Number(row.counts[p]) : ''}</td>`).join('')}
                  <td class="val-red">${Number(row.total || 0)}</td>
                </tr>
              `).join('')}
            </tbody>
            <tfoot>
              <tr class="row-subtotal">
                <td rowspan="2" style="text-align:center;">Sub-Total</td>
                ${courses.map(c => `<td>${Number(sheet.subTotals?.[c] || 0)}</td>`).join('')}
                ${patrons.map(p => `<td rowspan="2">${Number(sheet.subTotals?.[p] || 0)}</td>`).join('')}
                <td rowspan="2" style="background:#fef08a;font-size:12px;">${Number(sheet.grandTotal || 0)}</td>
              </tr>
              <tr class="row-subtotal">
                <td colspan="${courses.length}" style="text-align:center;">${Number(sheet.courseSubTotal || 0)}</td>
              </tr>
            </tfoot>
          </table>
          <div class="cvsu-grand-total-note">GRAND TOTAL</div>
        `;
      } else if (sheet.layout === 'lcc') {
        const lccs = sheet.lccClasses || [];
        const totalDataCols = (lccs.length * 3) + 1 + 4;
        bodyHtml = `
          <table class="cvsu-grid-table" style="font-size:9.5px;">
            <thead>
              <tr class="hdr-yellow">
                <th rowspan="3">DATE</th>
                <th colspan="${totalDataCols}">LIBRARY OF CONGRESS CLASSIFICATION (LCC)</th>
              </tr>
              <tr class="hdr-cyan">
                ${lccs.map(lcc => `<th colspan="3">${escHtml(lcc)}</th>`).join('')}
                <th>FICTION</th>
                <th rowspan="2" style="background:#fef08a;">Sub-Total<br>Reference</th>
                <th rowspan="2" style="background:#fef08a;">Sub-Total<br>Circulation</th>
                <th rowspan="2" style="background:#fef08a;">Sub-Total<br>Filipiniana</th>
                <th rowspan="2" style="background:#fef08a;">TOTAL</th>
              </tr>
              <tr class="hdr-sub">
                ${lccs.map(() => '<th>R</th><th>C</th><th>F</th>').join('')}
                <th>Fic.</th>
              </tr>
            </thead>
            <tbody>
              ${(sheet.dateRows || []).map(row => `
                <tr>
                  <td class="date-cell">${escHtml(row.label)}</td>
                  ${lccs.map(lcc => {
                    const cell = row.cells?.[lcc] || { R: 0, C: 0, F: 0 };
                    return `<td>${cell.R || ''}</td><td>${cell.C || ''}</td><td>${cell.F || ''}</td>`;
                  }).join('')}
                  <td>${row.cells?.['Fic.'] || ''}</td>
                  <td class="val-red">${Number(row.cells?.subR || 0)}</td>
                  <td class="val-red">${Number(row.cells?.subC || 0)}</td>
                  <td class="val-red">${Number(row.cells?.subF || 0)}</td>
                  <td class="val-red">${Number(row.cells?.total || 0)}</td>
                </tr>
              `).join('')}
            </tbody>
            <tfoot>
              <tr class="row-subtotal">
                <td>Sub-Total:</td>
                ${lccs.map(lcc => {
                  const st = sheet.colSubTotals?.[lcc] || { R: 0, C: 0, F: 0 };
                  return `<td>${st.R}</td><td>${st.C}</td><td>${st.F}</td>`;
                }).join('')}
                <td rowspan="2" style="background:#fed7aa;">${Number(sheet.ficTotal || 0)}</td>
                <td rowspan="2">${Number(sheet.subRefTotal || 0)}</td>
                <td rowspan="2">${Number(sheet.subCircTotal || 0)}</td>
                <td rowspan="2">${Number(sheet.subFilTotal || 0)}</td>
                <td rowspan="2" style="background:#fef08a;font-size:11.5px;">${Number(sheet.grandTotal || 0)}</td>
              </tr>
              <tr class="row-total">
                <td>TOTAL:</td>
                ${lccs.map(lcc => `<td colspan="3">${Number(sheet.classTotals?.[lcc] || 0)}</td>`).join('')}
              </tr>
            </tfoot>
          </table>
          <div class="cvsu-grand-total-note">GRAND TOTAL</div>
        `;
      } else if (sheet.layout === 'time') {
        const slots = sheet.timeSlots || {};
        const slotKeys = Object.keys(slots);
        bodyHtml = `
          <table class="cvsu-grid-table">
            <thead>
              <tr class="hdr-yellow">
                <th>DATE</th>
                ${slotKeys.map(hk => `<th>${escHtml(slots[hk])}</th>`).join('')}
                <th>TOTAL</th>
              </tr>
            </thead>
            <tbody>
              ${(sheet.dateRows || []).map((row, idx) => `
                <tr class="${idx % 2 === 1 ? 'stripe-row' : ''}">
                  <td class="date-cell">${escHtml(row.label)}</td>
                  ${slotKeys.map(hk => `<td>${row.counts?.[hk] ? Number(row.counts[hk]) : ''}</td>`).join('')}
                  <td class="val-red">${Number(row.total || 0)}</td>
                </tr>
              `).join('')}
            </tbody>
            <tfoot>
              <tr class="row-subtotal">
                <td style="background:#fef08a;color:#0f172a;">TOTAL:</td>
                ${slotKeys.map(hk => `<td>${Number(sheet.slotTotals?.[hk] || 0)}</td>`).join('')}
                <td style="background:#fef08a;font-size:12px;">${Number(sheet.grandTotal || 0)}</td>
              </tr>
            </tfoot>
          </table>
          <div class="cvsu-grand-total-note">GRAND TOTAL</div>
        `;
      } else if (sheet.layout === 'summary') {
        const lccs = sheet.lccClasses || [];
        const slots = sheet.timeSlots || {};
        const slotKeys = Object.keys(slots);
        const courseLabels = sheet.courseLabels || [];
        const topKpiHtml = sheet.summaryStyle === 'full_lcc' ? `
          <div class="cvsu-summary-top-kpis">
            <div class="cvsu-summary-top-row"><span>${escHtml(sheet.kpiTotalLabel || 'TOTAL BOOKS BORROWED')}:</span><span class="kpi-num">${Number(sheet.totalCount || 0)}</span></div>
            <div class="cvsu-summary-top-row"><span>REFERENCE:</span><span class="kpi-num">${Number(sheet.refTotal || 0)}</span></div>
            <div class="cvsu-summary-top-row"><span>CIRCULATION:</span><span class="kpi-num">${Number(sheet.circTotal || 0)}</span></div>
            <div class="cvsu-summary-top-row"><span>FILIPINIANA:</span><span class="kpi-num">${Number(sheet.filTotal || 0)}</span></div>
            <div class="cvsu-summary-top-row"><span>FICTION:</span><span class="kpi-num">${Number(sheet.ficTotal || 0)}</span></div>
          </div>
        ` : '';

        const lccTableHtml = sheet.summaryStyle === 'full_lcc' ? `
          <div class="cvsu-panel-box">
            <table class="cvsu-grid-table">
              <thead>
                <tr class="hdr-yellow">
                  <th>LCC<br>Classification</th>
                  <th>REFERENCE</th>
                  <th>CIRCULATION</th>
                  <th>FILIPINIANA</th>
                  <th>FICTION</th>
                  <th>TOTAL</th>
                </tr>
              </thead>
              <tbody>
                ${lccs.map((lcc, idx) => {
                  const r = sheet.lccRows?.[lcc] || { R: 0, C: 0, F: 0, TOTAL: 0 };
                  return `
                    <tr>
                      <td style="font-weight:700;">${escHtml(lcc)}</td>
                      <td>${Number(r.R)}</td>
                      <td>${Number(r.C)}</td>
                      <td>${Number(r.F)}</td>
                      ${idx === 0 ? `<td rowspan="${lccs.length}">${Number(sheet.ficTotal || 0)}</td>` : ''}
                      <td class="val-red">${Number(r.TOTAL)}</td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
              <tfoot>
                <tr class="row-subtotal">
                  <td>TOTAL:</td>
                  <td>${Number(sheet.refTotal || 0)}</td>
                  <td>${Number(sheet.circTotal || 0)}</td>
                  <td>${Number(sheet.filTotal || 0)}</td>
                  <td>${Number(sheet.ficTotal || 0)}</td>
                  <td style="background:#fef08a;">${Number(sheet.totalCount || 0)}</td>
                </tr>
              </tfoot>
            </table>
            <div class="cvsu-grand-total-note">Grand Total</div>
          </div>
        ` : '';

        const timeTableHtml = (sheet.summaryStyle === 'full_lcc' || sheet.summaryStyle === 'course_time') ? `
          <div class="cvsu-panel-box" style="max-width:240px;">
            <table class="cvsu-grid-table">
              <thead>
                <tr class="hdr-yellow">
                  <th>TIME</th>
                  <th>TOTAL</th>
                </tr>
              </thead>
              <tbody>
                ${slotKeys.map(hk => `
                  <tr>
                    <td style="font-weight:700;">${escHtml(slots[hk])}</td>
                    <td class="val-red">${Number(sheet.timeTotals?.[hk] || 0)}</td>
                  </tr>
                `).join('')}
              </tbody>
              <tfoot>
                <tr class="row-subtotal">
                  <td>TOTAL:</td>
                  <td>${Number(sheet.timeGrand || 0)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        ` : '';

        const courseTableHtml = `
          <div class="cvsu-panel-box" style="max-width:250px;">
            <table class="cvsu-grid-table">
              <thead>
                <tr class="hdr-yellow">
                  <th>COURSE</th>
                  <th>TOTAL</th>
                </tr>
              </thead>
              <tbody>
                ${courseLabels.map(cp => `
                  <tr>
                    <td style="font-weight:700;">${escHtml(cp)}</td>
                    <td class="val-red">${Number(sheet.courseTotals?.[cp] || 0)}</td>
                  </tr>
                `).join('')}
              </tbody>
              <tfoot>
                <tr class="row-subtotal">
                  <td>TOTAL:</td>
                  <td>${Number(sheet.courseGrand || 0)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        `;

        bodyHtml = `
          ${topKpiHtml}
          <div class="cvsu-summary-panels">
            ${lccTableHtml}
            ${sheet.summaryStyle === 'course_time' ? `${courseTableHtml}${timeTableHtml}` : `${timeTableHtml}${courseTableHtml}`}
          </div>
        `;
      }

      return `<div class="cvsu-official-sheet">${headerHtml}${bodyHtml}${sigHtml}</div>`;
    }

    function renderActiveReportPreview() {
      if (!lastReport) return;
      if (lastReport.sheet) {
        if (cvsuPreviewWrap) {
          cvsuPreviewWrap.innerHTML = buildCvsuOfficialSheetHtml(lastReport.sheet);
          cvsuPreviewWrap.classList.remove('hidden-field');
        }
        if (genericTableWrap) genericTableWrap.classList.add('hidden-field');
      } else {
        if (cvsuPreviewWrap) cvsuPreviewWrap.classList.add('hidden-field');
        if (genericTableWrap) genericTableWrap.classList.remove('hidden-field');
        thead.innerHTML = '<tr>' + lastReport.columns.map(c => `<th>${escHtml(c)}</th>`).join('') + '</tr>';
        if (lastReport.rows.length === 0) {
          tbody.innerHTML = `<tr><td colspan="${lastReport.columns.length}" style="text-align:center;color:#94a3b8;padding:18px;">No records found for this report filter.</td></tr>`;
        } else {
          tbody.innerHTML = lastReport.rows.map(r => '<tr>' + r.map(cell => `<td>${escHtml(cell)}</td>`).join('') + '</tr>').join('');
        }
      }
    }

    [prepNameEl, prepTitleEl, certNameEl, certTitleEl].forEach(inp => {
      inp?.addEventListener('input', () => {
        if (lastReport && lastReport.sheet) renderActiveReportPreview();
      });
    });

    function escapeCsvCell(v) {
      const s = String(v ?? '');
      return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }

    function downloadCsv(filename, columns, rows) {
      const lines = [columns.map(escapeCsvCell).join(',')];
      rows.forEach(r => lines.push(r.map(escapeCsvCell).join(',')));
      const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    }

    function parseCsvText(text) {
      const rows = [];
      let row = [];
      let cur = '';
      let inQuotes = false;
      const clean = text.replace(/^\uFEFF/, '');
      for (let i = 0; i < clean.length; i++) {
        const ch = clean[i];
        if (inQuotes) {
          if (ch === '"' && clean[i + 1] === '"') {
            cur += '"';
            i++;
          } else if (ch === '"') {
            inQuotes = false;
          } else {
            cur += ch;
          }
        } else if (ch === '"') {
          inQuotes = true;
        } else if (ch === ',') {
          row.push(cur.trim());
          cur = '';
        } else if (ch === '\r' || ch === '\n') {
          if (ch === '\r' && clean[i + 1] === '\n') i++;
          row.push(cur.trim());
          if (row.some(c => c !== '')) rows.push(row);
          row = [];
          cur = '';
        } else {
          cur += ch;
        }
      }
      if (cur !== '' || row.length > 0) {
        row.push(cur.trim());
        if (row.some(c => c !== '')) rows.push(row);
      }
      if (rows.length < 2) return [];
      const headers = rows[0].map(h => h.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''));
      return rows.slice(1).map(vals => {
        const obj = {};
        headers.forEach((h, idx) => { obj[h] = vals[idx] ?? ''; });
        return obj;
      });
    }

    async function generateReport() {
      const engine = window.CvsuCirculationEngine;
      if (!engine || !engine.API_BASE) {
        showToast('Live reports require HTTP/MySQL server.', 'error');
        return null;
      }
      const params = new URLSearchParams({
        type: typeEl.value,
        breakdown: breakdownEl ? breakdownEl.value : 'summary',
        date: dateEl.value || todayIso,
        month: monthEl.value || todayIso.slice(0, 7),
        year: (yearEl && yearEl.value) ? yearEl.value : String(now.getFullYear()),
        from: (fromEl && fromEl.value) ? fromEl.value : monthStartIso,
        to: (toEl && toEl.value) ? toEl.value : todayIso
      });
      if (studentEl && studentEl.value.trim()) {
        params.set('student', studentEl.value.trim());
      }
      const res = await fetch(`${engine.API_BASE}reports/generate.php?${params.toString()}`, { credentials: 'same-origin' });
      const json = await res.json();
      if (json.status !== 'success') {
        showToast(json.message || 'Could not generate report.', 'error');
        return null;
      }
      lastReport = json;
      const recLabel = json.sheet
        ? `${json.title} — ${json.subtitle}`
        : `${json.title} — ${json.subtitle} (${json.rows.length} record${json.rows.length === 1 ? '' : 's'})`;
      metaBanner.textContent = recLabel;
      renderActiveReportPreview();
      return json;
    }

    document.getElementById('generateReportBtn').addEventListener('click', generateReport);
    breakdownEl?.addEventListener('change', () => {
      if (typeEl.value.startsWith('cvsu_')) generateReport();
    });

    document.getElementById('exportReportCsvBtn').addEventListener('click', async function() {
      const rep = await generateReport();
      if (!rep) return;
      const suffix = rep.sheet ? `${breakdownEl?.value || 'sheet'}_${monthEl.value || yearEl?.value || todayIso}` : todayIso;
      downloadCsv(`${typeEl.value}_${suffix}.csv`, rep.columns, rep.rows);
      showToast('Report exported to Excel-compatible CSV.', 'success');
    });

    document.getElementById('printReportBtn').addEventListener('click', async function() {
      const rep = await generateReport();
      if (!rep) return;
      const isCvsu = Boolean(rep.sheet);
      const isLandscape = isCvsu && rep.sheet.layout !== 'summary';
      const win = window.open('', '_blank', isLandscape ? 'width=1200,height=780' : 'width=960,height=760');
      if (!win) {
        showToast('Allow popups to print or save PDF.', 'error');
        return;
      }

      if (isCvsu) {
        const sheetHtml = buildCvsuOfficialSheetHtml(rep.sheet);
        win.document.write(`<!DOCTYPE html><html><head><title>${escHtml(rep.title)}</title>
          <style>
            @page { size: ${isLandscape ? 'landscape' : 'portrait'}; margin: 10mm; }
            * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
            body { margin: 0; padding: 14px; font-family: Arial, Helvetica, sans-serif; color: #0f172a; background: #fff; }
            .cvsu-official-header { display: flex; align-items: center; justify-content: center; gap: 14px; margin-bottom: 10px; text-align: center; }
            .cvsu-official-header img { width: 52px; height: 52px; object-fit: contain; }
            .cvsu-official-header-text { line-height: 1.25; font-size: 11px; }
            .univ-name { font-weight: 800; font-size: 13px; }
            .campus-name { font-weight: 700; font-size: 11.5px; }
            .office-name { font-weight: 800; font-size: 11.5px; margin-top: 2px; }
            .cvsu-official-title-block { text-align: center; margin-bottom: 8px; }
            .cvsu-official-title-block h4 { margin: 0; font-size: 12.5px; font-weight: 800; }
            .cvsu-official-title-block .sub-title { font-size: 11px; font-weight: 700; margin-top: 2px; }
            .cvsu-official-period { font-size: 11px; font-weight: 700; margin-bottom: 6px; }
            .cvsu-official-period span { color: #b91c1c; border-bottom: 1px solid #0f172a; padding: 0 8px 1px 4px; }
            .cvsu-grid-table { width: 100%; border-collapse: collapse; font-size: ${rep.sheet.layout === 'lcc' ? '8px' : '9.5px'}; margin-bottom: 6px; }
            .cvsu-grid-table th, .cvsu-grid-table td { border: 1px solid #334155; padding: ${rep.sheet.layout === 'lcc' ? '2px 2px' : '3px 4px'}; text-align: center; }
            .cvsu-grid-table td.date-cell { text-align: left; font-weight: 600; white-space: nowrap; }
            .cvsu-grid-table thead tr.hdr-yellow th { background: #ffff00; font-weight: 800; }
            .cvsu-grid-table thead tr.hdr-cyan th { background: #67e8f9; font-weight: 700; }
            .cvsu-grid-table thead tr.hdr-sub th { background: #fef9c3; font-weight: 700; }
            .cvsu-grid-table tbody tr.stripe-row td { background: #e2e8f0; }
            .cvsu-grid-table tfoot tr.row-subtotal td { background: #fed7aa; font-weight: 700; color: #b91c1c; }
            .cvsu-grid-table tfoot tr.row-total td { background: #ffff00; font-weight: 800; color: #b91c1c; }
            .val-red { color: #b91c1c; font-weight: 700; }
            .cvsu-grand-total-note { text-align: right; font-size: 10px; font-weight: 800; margin: 2px 0 10px; }
            .cvsu-summary-top-kpis { margin: 0 auto 12px; max-width: 310px; font-size: 11px; }
            .cvsu-summary-top-row { display: flex; justify-content: space-between; border-bottom: 1px solid #475569; padding: 3px 0; font-weight: 700; }
            .kpi-num { color: #b91c1c; min-width: 50px; text-align: center; }
            .cvsu-summary-panels { display: flex; gap: 14px; align-items: flex-start; justify-content: center; }
            .cvsu-official-signatories { display: grid; grid-template-columns: 1fr 1fr; gap: 36px; margin-top: 20px; font-size: 11px; }
            .cvsu-sign-label { margin-bottom: 22px; }
            .cvsu-sign-name { font-weight: 800; text-transform: uppercase; }
            .cvsu-sign-title { font-size: 10.5px; color: #334155; }
          </style>
        </head><body>${sheetHtml}</body></html>`);
        win.document.close();
        win.focus();
        setTimeout(() => win.print(), 250);
        return;
      }

      const tableHtml = `
        <table border="1" cellspacing="0" cellpadding="6" style="width:100%;border-collapse:collapse;font-size:12px;">
          <thead><tr style="background:#f1f5f9;">${rep.columns.map(c => `<th align="left">${escHtml(c)}</th>`).join('')}</tr></thead>
          <tbody>${rep.rows.length ? rep.rows.map(r => `<tr>${r.map(c => `<td>${escHtml(c)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${rep.columns.length}" align="center">No records</td></tr>`}</tbody>
        </table>
      `;
      win.document.write(`<!DOCTYPE html><html><head><title>${escHtml(rep.title)}</title></head><body style="font-family:Arial,sans-serif;padding:24px;">
        <h2 style="margin:0 0 4px 0;color:#065f46;">Cavite State University - Imus Campus Library</h2>
        <h3 style="margin:0 0 4px 0;">${escHtml(rep.title)}</h3>
        <p style="margin:0 0 16px 0;color:#475569;font-size:13px;">${escHtml(rep.subtitle)}</p>
        ${tableHtml}
      </body></html>`);
      win.document.close();
      win.focus();
      win.print();
    });

    document.getElementById('exportBooksCsvBtn').addEventListener('click', function() {
      const books = getBooksList();
      const cols = ['book_code', 'accession_number', 'classification_number', 'isbn', 'title', 'author', 'publisher', 'publication_year', 'category', 'collection_type', 'call_number', 'total_copies', 'available_copies', 'room_use'];
      const rows = books.map(b => [b.id, b.accessionNumber, b.classificationNumber, b.isbn, b.title, b.author, b.publisher, b.publicationYear, b.category, b.collectionType || 'circulation', b.location, b.totalCopies, b.availableCopies, b.isRoomUseOnly ? 'YES' : 'NO']);
      downloadCsv(`cvsu_books_export_${todayIso}.csv`, cols, rows);
      showToast('Exported books catalog CSV.', 'success');
    });

    document.getElementById('downloadBookTplBtn').addEventListener('click', function() {
      const cols = ['book_code', 'accession_number', 'classification_number', 'isbn', 'title', 'author', 'publisher', 'publication_year', 'category', 'collection_type', 'call_number', 'total_copies', 'room_use'];
      const sample = [['BK-SAMPLE-01', 'ACC-2026-00999', '005.1', '978-0132350884', 'Clean Architecture', 'Robert C. Martin', 'Pearson', '2017', 'CS & IT', 'circulation', 'QA 76.76 .M37', '3', 'NO']];
      downloadCsv('cvsu_books_import_template.csv', cols, sample);
    });

    document.getElementById('importBooksFile').addEventListener('change', async function() {
      const file = this.files[0];
      if (!file) return;
      const text = await file.text();
      const rows = parseCsvText(text);
      if (rows.length === 0) {
        showToast('CSV file is empty or invalid.', 'error');
        this.value = '';
        return;
      }
      const engine = window.CvsuCirculationEngine;
      const res = await fetch(`${engine.API_BASE}books/import.php`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ books: rows })
      });
      const json = await res.json();
      showToast(json.message || 'Import finished.', json.status === 'success' ? 'success' : 'error');
      if (json.status === 'success') {
        await engine.syncFromServer();
        render();
      }
      this.value = '';
    });

    document.getElementById('exportStudentsCsvBtn').addEventListener('click', async function() {
      await loadStudents();
      const cols = ['student_number', 'full_name', 'email', 'mobile_number', 'course', 'patron_type', 'year_level', 'campus', 'account_status'];
      const rows = cachedStudents.map(s => [s.student_number, s.full_name, s.email, s.mobile_number, s.course, s.patron_type || 'student', s.year_level, s.campus, s.account_status]);
      downloadCsv(`cvsu_students_export_${todayIso}.csv`, cols, rows);
      showToast('Exported students records CSV.', 'success');
    });

    document.getElementById('downloadStudentTplBtn').addEventListener('click', function() {
      const cols = ['student_number', 'full_name', 'email', 'mobile_number', 'course', 'patron_type', 'year_level', 'campus', 'account_status'];
      const sample = [['202610099', 'Maria Clara Santos', 'maria.santos@cvsu.edu.ph', '09171239999', 'BS Information Technology', 'student', '1st Year', 'Imus Campus', 'active']];
      downloadCsv('cvsu_students_import_template.csv', cols, sample);
    });

    document.getElementById('importStudentsFile').addEventListener('change', async function() {
      const file = this.files[0];
      if (!file) return;
      const text = await file.text();
      const rows = parseCsvText(text);
      if (rows.length === 0) {
        showToast('CSV file is empty or invalid.', 'error');
        this.value = '';
        return;
      }
      const engine = window.CvsuCirculationEngine;
      const res = await fetch(`${engine.API_BASE}students/import.php`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ students: rows })
      });
      const json = await res.json();
      showToast(json.message || 'Import finished.', json.status === 'success' ? 'success' : 'error');
      if (json.status === 'success') {
        await loadStudents();
      }
      this.value = '';
    });
  }

  // =======================================================================
  // Phase 4: Inventory Monitoring Module & Enhanced Transaction Logs
  // =======================================================================
  function initInventoryAndLogs() {
    const engine = window.CvsuCirculationEngine;
    if (!engine || !engine.API_BASE) return;

    let lastInventoryData = null;
    let lastTxnLogs = [];

    function exportSimpleCsv(filename, headers, rows) {
      const csvEsc = v => {
        const s = String(v ?? '');
        return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      const lines = [headers.map(csvEsc).join(',')]
        .concat(rows.map(r => r.map(csvEsc).join(',')));
      const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    }

    function statusBadgeHtml(st) {
      const map = {
        available: ['#dcfce7', '#166534', 'AVAILABLE'],
        borrowed:  ['#dbeafe', '#1d4ed8', 'BORROWED'],
        returned:  ['#ccfbf1', '#0f766e', 'RETURNED'],
        overdue:   ['#ffedd5', '#c2410c', 'OVERDUE'],
        damaged:   ['#fef3c7', '#b45309', 'DAMAGED'],
        lost:      ['#fee2e2', '#dc2626', 'LOST']
      };
      const [bg, fg, label] = map[st] || ['#f1f5f9', '#475569', String(st || 'N/A').toUpperCase()];
      return `<span style="display:inline-block;padding:2px 8px;border-radius:10px;font-size:11px;font-weight:700;background:${bg};color:${fg};">${label}</span>`;
    }

    // --- Inventory Monitoring ---
    const invSearchEl = document.getElementById('invSearchInput');
    const invStatusEl = document.getElementById('invStatusFilter');
    const invThead = document.getElementById('adminInventoryThead');
    const invTbody = document.getElementById('adminInventoryTbody');
    const invBadge = document.getElementById('invResultBadge');

    async function loadInventoryMonitor() {
      const statusVal = invStatusEl ? invStatusEl.value : 'all';
      const qVal = invSearchEl ? invSearchEl.value.trim() : '';

      // Highlight active KPI card
      document.querySelectorAll('#invKpiGrid .inv-kpi-card').forEach(card => {
        card.classList.toggle('active-filter', card.getAttribute('data-inv-filter') === statusVal);
      });

      if (invTbody) {
        invTbody.innerHTML = '<tr><td colspan="8" class="empty-cell">Loading inventory monitoring data...</td></tr>';
      }

      try {
        const params = new URLSearchParams({ status: statusVal });
        if (qVal) params.set('q', qVal);
        const res = await fetch(`${engine.API_BASE}books/inventory.php?${params.toString()}`, { credentials: 'same-origin' });
        const json = await res.json();
        if (!res.ok || json.status !== 'success' || !json.data) {
          if (invTbody) invTbody.innerHTML = `<tr><td colspan="8" class="empty-cell">${escHtml(json.message || 'Could not load inventory.')}</td></tr>`;
          return;
        }
        lastInventoryData = json.data;
        const s = json.data.summary || {};

        const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = String(v ?? 0); };
        setTxt('invCountAvailable', s.available);
        setTxt('invCountBorrowed', s.borrowed);
        setTxt('invCountReturned', s.returned);
        setTxt('invCountOverdue', s.overdue);
        setTxt('invCountDamaged', s.damaged);
        setTxt('invCountLost', s.lost);

        if (statusVal === 'all' || statusVal === 'available') {
          const rows = json.data.catalog || [];
          if (invBadge) invBadge.textContent = `${rows.length} title${rows.length === 1 ? '' : 's'}`;
          if (invThead) {
            invThead.innerHTML = `<tr>
              <th>Book &amp; QR Code</th>
              <th>Shelf / Call #</th>
              <th>Total</th>
              <th>Available</th>
              <th>Borrowed</th>
              <th>Overdue</th>
              <th>Damaged / Lost</th>
              <th>Actions</th>
            </tr>`;
          }
          if (rows.length === 0) {
            invTbody.innerHTML = '<tr><td colspan="8" class="empty-cell">No books match this inventory filter.</td></tr>';
            return;
          }
          invTbody.innerHTML = rows.map(b => {
            const availColor = Number(b.available_copies) > 0 ? '#16a34a' : '#dc2626';
            const dmg = Number(b.damaged_count || 0);
            const lst = Number(b.lost_count || 0);
            const ovd = Number(b.overdue_count || 0);
            return `
              <tr>
                <td>
                  <strong>${escHtml(b.title)}</strong>
                  <div style="font-size:11px;color:#64748b;font-family:monospace;">${escHtml(b.book_code)} &bull; ${escHtml(b.accession_number || 'N/A')}</div>
                </td>
                <td>
                  <div>${escHtml(b.call_number)}</div>
                  ${b.shelf_location ? `<div style="font-size:11px;color:#0f766e;font-weight:600;">${escHtml(b.shelf_location)}</div>` : ''}
                </td>
                <td><strong>${Number(b.total_copies)}</strong></td>
                <td><strong style="color:${availColor};">${Number(b.available_copies)}</strong></td>
                <td>${Number(b.active_borrowed || 0)}</td>
                <td><strong style="color:${ovd > 0 ? '#dc2626' : '#64748b'};">${ovd}</strong></td>
                <td>
                  <span style="color:${dmg > 0 ? '#b45309' : '#64748b'};font-weight:${dmg > 0 ? '700' : '400'};">${dmg} dmg</span> /
                  <span style="color:${lst > 0 ? '#dc2626' : '#64748b'};font-weight:${lst > 0 ? '700' : '400'};">${lst} lost</span>
                </td>
                <td>
                  <div style="display:flex;gap:5px;flex-wrap:wrap;">
                    <button type="button" class="btn-tbl-sm btn-inv-copies" data-code="${escHtml(b.book_code)}" style="color:#0284c7;border-color:#bae6fd;">Inspect Copies</button>
                  </div>
                </td>
              </tr>
            `;
          }).join('');

          invTbody.querySelectorAll('.btn-inv-copies').forEach(btn => {
            btn.addEventListener('click', () => openBookCopiesModal(btn.getAttribute('data-code')));
          });
        } else {
          const recs = json.data.records || [];
          if (invBadge) invBadge.textContent = `${recs.length} record${recs.length === 1 ? '' : 's'}`;
          if (invThead) {
            invThead.innerHTML = `<tr>
              <th>Ref / Barcode</th>
              <th>Book &amp; Shelf</th>
              <th>Borrower / Source</th>
              <th>Dates</th>
              <th>Status</th>
              <th>Fine / Notes</th>
              <th>Action</th>
            </tr>`;
          }
          if (recs.length === 0) {
            invTbody.innerHTML = `<tr><td colspan="7" class="empty-cell">No materials currently marked as <strong>${escHtml(statusVal.toUpperCase())}</strong>.</td></tr>`;
            return;
          }
          invTbody.innerHTML = recs.map(r => {
            const isCopyRec = r.record_source === 'copy';
            const datesHtml = isCopyRec
              ? `<span style="font-size:11.5px;color:#64748b;">Updated: ${escHtml(String(r.actual_return_date || '').slice(0, 10) || '—')}</span>`
              : `<div style="font-size:11.5px;">Borrowed: ${escHtml(r.borrow_date || '—')}</div>
                 <div style="font-size:11.5px;">Due: <strong>${escHtml(r.due_date || '—')}</strong>${r.actual_return_date ? ` &bull; Ret: ${escHtml(r.actual_return_date)}` : ''}</div>`;
            const fineVal = Number(r.live_fine_amount ?? r.fine_amount ?? 0);
            const noteHtml = [
              fineVal > 0 ? `<strong style="color:#dc2626;">₱${fineVal.toFixed(2)}</strong>` : '',
              r.replacement_status === 'pending_replacement' ? '<span style="color:#b45309;font-weight:700;font-size:11px;">Replacement Pending</span>' : '',
              r.notes ? `<div style="font-size:11px;color:#64748b;">${escHtml(r.notes)}</div>` : ''
            ].filter(Boolean).join(' ');

            const actionBtn = isCopyRec
              ? `<button type="button" class="btn-tbl-sm btn-inv-restore-copy" data-copy-id="${Number(r.copy_id)}" style="color:#16a34a;border-color:#86efac;background:#f0fdf4;">Mark Available</button>`
              : `<button type="button" class="btn-tbl-sm btn-inv-copies" data-code="${escHtml(r.book_code)}" style="color:#0284c7;border-color:#bae6fd;">Inspect Copies</button>`;

            return `
              <tr>
                <td><code style="font-weight:700;">${escHtml(r.ref_code)}</code></td>
                <td>
                  <strong>${escHtml(r.book_title)}</strong>
                  <div style="font-size:11px;color:#64748b;">${escHtml(r.book_code)}${r.shelf_location ? ` &bull; ${escHtml(r.shelf_location)}` : ''}</div>
                </td>
                <td>
                  <strong>${escHtml(r.student_name || 'Physical Copy')}</strong>
                  ${r.student_number ? `<div style="font-size:11px;color:#64748b;font-family:monospace;">${escHtml(r.student_number)}</div>` : ''}
                </td>
                <td>${datesHtml}</td>
                <td>${statusBadgeHtml(statusVal === 'overdue' ? 'overdue' : (r.return_status || statusVal))}</td>
                <td>${noteHtml || '<span style="color:#94a3b8;">—</span>'}</td>
                <td>${actionBtn}</td>
              </tr>
            `;
          }).join('');

          invTbody.querySelectorAll('.btn-inv-copies').forEach(btn => {
            btn.addEventListener('click', () => openBookCopiesModal(btn.getAttribute('data-code')));
          });
          invTbody.querySelectorAll('.btn-inv-restore-copy').forEach(btn => {
            btn.addEventListener('click', async () => {
              const copyId = Number(btn.getAttribute('data-copy-id'));
              const r = await fetch(`${engine.API_BASE}books/inventory.php`, {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ copy_id: copyId, condition_status: 'available', notes: 'Repaired / verified available in Inventory Monitor' })
              });
              const j = await r.json();
              showToast(j.message || 'Copy updated.', j.status === 'success' ? 'success' : 'error');
              if (j.status === 'success') loadInventoryMonitor();
            });
          });
        }
      } catch (err) {
        if (invTbody) invTbody.innerHTML = '<tr><td colspan="8" class="empty-cell">Network error loading inventory.</td></tr>';
      }
    }

    document.querySelectorAll('#invKpiGrid .inv-kpi-card').forEach(card => {
      card.addEventListener('click', function() {
        const target = this.getAttribute('data-inv-filter') || 'all';
        if (invStatusEl) {
          invStatusEl.value = (invStatusEl.value === target) ? 'all' : target;
        }
        loadInventoryMonitor();
      });
    });
    invStatusEl?.addEventListener('change', loadInventoryMonitor);
    invSearchEl?.addEventListener('input', loadInventoryMonitor);
    document.getElementById('refreshInventoryBtn')?.addEventListener('click', loadInventoryMonitor);

    document.getElementById('exportInventoryCsvBtn')?.addEventListener('click', function() {
      if (!lastInventoryData) return;
      const todayIso = engine.toYmd(new Date());
      const st = lastInventoryData.filter || 'all';
      if (st === 'all' || st === 'available') {
        const cols = ['book_code', 'accession_number', 'title', 'author', 'shelf_location', 'call_number', 'total_copies', 'available_copies', 'active_borrowed', 'overdue_count', 'damaged_count', 'lost_count'];
        const rows = (lastInventoryData.catalog || []).map(b => cols.map(c => b[c] ?? ''));
        exportSimpleCsv(`cvsu_inventory_${st}_${todayIso}.csv`, cols, rows);
      } else {
        const cols = ['ref_code', 'book_code', 'book_title', 'shelf_location', 'student_number', 'student_name', 'borrow_date', 'due_date', 'actual_return_date', 'return_status', 'notes'];
        const rows = (lastInventoryData.records || []).map(r => cols.map(c => r[c] ?? ''));
        exportSimpleCsv(`cvsu_inventory_${st}_${todayIso}.csv`, cols, rows);
      }
      showToast('Inventory CSV exported.', 'success');
    });

    // --- Dedicated Transaction Logs ---
    const logSearchEl = document.getElementById('txnLogSearchInput');
    const logStatusEl = document.getElementById('txnLogStatusFilter');
    const logFromEl = document.getElementById('txnLogFromDate');
    const logToEl = document.getElementById('txnLogToDate');
    const logTbody = document.getElementById('adminTxnLogsTbody');
    const logCountBadge = document.getElementById('txnLogsCountBadge');

    async function loadTransactionLogs() {
      if (!logTbody) return;
      logTbody.innerHTML = '<tr><td colspan="8" class="empty-cell">Loading transaction logs...</td></tr>';
      try {
        const params = new URLSearchParams();
        if (logSearchEl?.value.trim()) params.set('q', logSearchEl.value.trim());
        if (logStatusEl?.value && logStatusEl.value !== 'all') params.set('status', logStatusEl.value);
        if (logFromEl?.value) params.set('from', logFromEl.value);
        if (logToEl?.value) params.set('to', logToEl.value);

        const res = await fetch(`${engine.API_BASE}circulation/logs.php?${params.toString()}`, { credentials: 'same-origin' });
        const json = await res.json();
        if (!res.ok || json.status !== 'success') {
          logTbody.innerHTML = `<tr><td colspan="8" class="empty-cell">${escHtml(json.message || 'Could not load transaction logs.')}</td></tr>`;
          return;
        }
        lastTxnLogs = json.data || [];
        if (logCountBadge) {
          logCountBadge.textContent = `${lastTxnLogs.length} record${lastTxnLogs.length === 1 ? '' : 's'}`;
        }
        if (lastTxnLogs.length === 0) {
          logTbody.innerHTML = '<tr><td colspan="8" class="empty-cell">No transactions match the selected filters.</td></tr>';
          return;
        }
        logTbody.innerHTML = lastTxnLogs.map(t => {
          const effStatus = t.effective_status || t.return_status;
          const fineNum = Number(t.effective_fine || 0);
          const fineHtml = fineNum > 0
            ? `<strong style="color:#dc2626;">₱${fineNum.toFixed(2)}</strong>${t.payment_status ? `<div style="font-size:10.5px;color:#64748b;text-transform:uppercase;">${escHtml(t.payment_status)}</div>` : ''}`
            : '<span style="color:#16a34a;">₱0.00</span>';
          const staffHtml = `<div>Issued: ${escHtml(t.librarian_name || 'Staff')}</div>`
            + (t.return_librarian_name ? `<div style="font-size:11px;color:#64748b;">Returned: ${escHtml(t.return_librarian_name)}</div>` : '');
          return `
            <tr>
              <td>
                <code style="font-weight:700;">${escHtml(t.transaction_code)}</code>
                <div style="font-size:11px;color:#64748b;">${escHtml(t.loan_type)}${Number(t.renewal_count || 0) > 0 ? ` · Renew ×${Number(t.renewal_count)}` : ''}</div>
              </td>
              <td>
                <strong>${escHtml(t.student_name)}</strong>
                <div style="font-size:11px;color:#64748b;font-family:monospace;">${escHtml(t.student_number)}</div>
              </td>
              <td>
                <strong>${escHtml(t.book_title)}</strong>
                <div style="font-size:11px;color:#64748b;font-family:monospace;">${escHtml(t.book_code)}</div>
              </td>
              <td>
                <div>${escHtml(t.borrow_date)}</div>
                <div style="font-size:11px;color:#64748b;">Due: <strong>${escHtml(t.due_date)}</strong></div>
              </td>
              <td>${t.actual_return_date ? escHtml(t.actual_return_date) : '<span style="color:#94a3b8;">Not returned</span>'}</td>
              <td>
                ${statusBadgeHtml(effStatus)}
                <div style="font-size:11px;color:#64748b;margin-top:2px;">Cond: ${escHtml(t.book_condition || 'good')}</div>
              </td>
              <td>${fineHtml}</td>
              <td style="font-size:12px;">${staffHtml}</td>
            </tr>
          `;
        }).join('');
      } catch (err) {
        logTbody.innerHTML = '<tr><td colspan="8" class="empty-cell">Network error loading transaction logs.</td></tr>';
      }
    }

    document.getElementById('filterTxnLogsBtn')?.addEventListener('click', loadTransactionLogs);
    logStatusEl?.addEventListener('change', loadTransactionLogs);
    logSearchEl?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); loadTransactionLogs(); } });
    document.getElementById('resetTxnLogsBtn')?.addEventListener('click', () => {
      if (logSearchEl) logSearchEl.value = '';
      if (logStatusEl) logStatusEl.value = 'all';
      if (logFromEl) logFromEl.value = '';
      if (logToEl) logToEl.value = '';
      loadTransactionLogs();
    });

    document.getElementById('exportTxnLogsCsvBtn')?.addEventListener('click', () => {
      if (lastTxnLogs.length === 0) {
        showToast('No transaction logs to export.', 'info');
        return;
      }
      const cols = ['transaction_code', 'student_number', 'student_name', 'book_code', 'book_title', 'loan_type', 'borrow_date', 'due_date', 'actual_return_date', 'effective_status', 'book_condition', 'effective_fine', 'payment_status', 'librarian_name', 'return_librarian_name'];
      const rows = lastTxnLogs.map(t => cols.map(c => t[c] ?? ''));
      exportSimpleCsv(`cvsu_transaction_logs_${engine.toYmd(new Date())}.csv`, cols, rows);
      showToast('Transaction logs CSV exported.', 'success');
    });

    document.getElementById('printTxnLogsBtn')?.addEventListener('click', () => {
      if (lastTxnLogs.length === 0) {
        showToast('No transaction logs to print.', 'info');
        return;
      }
      const win = window.open('', '_blank', 'width=960,height=720');
      if (!win) { window.print(); return; }
      const bodyRows = lastTxnLogs.map(t => `
        <tr>
          <td>${escHtml(t.transaction_code)}</td>
          <td>${escHtml(t.student_name)} (${escHtml(t.student_number)})</td>
          <td>${escHtml(t.book_title)}</td>
          <td>${escHtml(t.borrow_date)}</td>
          <td>${escHtml(t.due_date)}</td>
          <td>${escHtml(t.actual_return_date || '—')}</td>
          <td>${escHtml(String(t.effective_status || t.return_status).toUpperCase())}</td>
          <td>₱${Number(t.effective_fine || 0).toFixed(2)}</td>
          <td>${escHtml(t.librarian_name || 'Staff')}</td>
        </tr>
      `).join('');
      win.document.write(`<!DOCTYPE html><html><head><title>Transaction Logs</title></head><body style="font-family:Arial,sans-serif;padding:24px;">
        <h2 style="margin:0 0 4px 0;color:#065f46;">Cavite State University - Imus Campus Library</h2>
        <h3 style="margin:0 0 12px 0;">Official Circulation Transaction Logs (${lastTxnLogs.length} records)</h3>
        <table border="1" cellspacing="0" cellpadding="6" style="width:100%;border-collapse:collapse;font-size:11.5px;">
          <thead><tr style="background:#f1f5f9;"><th>Txn ID</th><th>Student</th><th>Book</th><th>Borrow Date</th><th>Due Date</th><th>Return Date</th><th>Status</th><th>Fine</th><th>Librarian</th></tr></thead>
          <tbody>${bodyRows}</tbody>
        </table>
      </body></html>`);
      win.document.close();
      win.focus();
      win.print();
    });

    // Auto-refresh when switching to Inventory Monitor or Transaction Logs tabs
    document.querySelectorAll('.admin-nav-btn[data-admin-view="inventory"]').forEach(btn => {
      btn.addEventListener('click', loadInventoryMonitor);
    });
    document.querySelectorAll('.admin-nav-btn[data-admin-view="logs"]').forEach(btn => {
      btn.addEventListener('click', loadTransactionLogs);
    });

    // Initial background load
    loadInventoryMonitor();
    loadTransactionLogs();
  }

  // =======================================================================
  // Phase 5: Admin Notifications & Library Announcements Controller
  // =======================================================================
  function initNotificationsAdmin() {
    const engine = window.CvsuCirculationEngine;
    if (!engine || !engine.API_BASE) return;

    const annListEl = document.getElementById('adminAnnouncementsList');
    const sentTbody = document.getElementById('adminSentNotificationsTbody');
    const summaryPill = document.getElementById('notifAlertSummaryPill');

    async function loadNotificationsAdmin() {
      try {
        const res = await fetch(`${engine.API_BASE}notifications/list.php`, { credentials: 'same-origin' });
        const json = await res.json();
        if (!res.ok || json.status !== 'success' || !json.data) return;

        const d = json.data;
        if (summaryPill) {
          summaryPill.textContent = `${Number(d.overdue_count || 0)} Overdue · ${Number(d.due_soon_count || 0)} Due Soon`;
        }

        const anns = d.announcements || [];
        if (annListEl) {
          if (anns.length === 0) {
            annListEl.innerHTML = '<div class="empty-cell">No announcements posted yet.</div>';
          } else {
            annListEl.innerHTML = anns.map(a => `
              <div class="admin-ann-item priority-${escHtml(a.priority || 'info')}">
                <div>
                  <strong style="font-size:13px;color:#0f172a;">${escHtml(a.title)}</strong>
                  <div style="font-size:12px;color:#475569;margin-top:3px;line-height:1.45;">${escHtml(a.body)}</div>
                  <div style="font-size:11px;color:#64748b;margin-top:4px;">${escHtml(String(a.priority || 'info').toUpperCase())} &bull; ${escHtml(a.posted_by || 'Staff')} &bull; ${escHtml(String(a.created_at || '').slice(0, 16))}</div>
                </div>
                <button type="button" class="btn-tbl-sm btn-del-ann" data-id="${Number(a.id)}" style="color:#dc2626;border-color:#fecaca;">Remove</button>
              </div>
            `).join('');

            annListEl.querySelectorAll('.btn-del-ann').forEach(btn => {
              btn.addEventListener('click', async () => {
                const id = Number(btn.getAttribute('data-id'));
                const r = await fetch(`${engine.API_BASE}notifications/announcements.php`, {
                  method: 'POST',
                  credentials: 'same-origin',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ action: 'delete', id })
                });
                const j = await r.json();
                showToast(j.message || 'Announcement removed.', j.status === 'success' ? 'success' : 'error');
                if (j.status === 'success') loadNotificationsAdmin();
              });
            });
          }
        }

        const notifs = d.notifications || [];
        if (sentTbody) {
          if (notifs.length === 0) {
            sentTbody.innerHTML = '<tr><td colspan="5" class="empty-cell">No notifications sent yet.</td></tr>';
          } else {
            sentTbody.innerHTML = notifs.map(n => `
              <tr>
                <td><span style="font-size:11px;font-weight:700;text-transform:uppercase;color:#0f766e;">${escHtml(String(n.category || '').replace(/_/g, ' '))}</span></td>
                <td>
                  <strong>${escHtml(n.student_name)}</strong>
                  <div style="font-size:11px;color:#64748b;font-family:monospace;">${escHtml(n.student_number)}</div>
                </td>
                <td>
                  <strong>${escHtml(n.title)}</strong>
                  <div style="font-size:11.5px;color:#475569;">${escHtml(n.message)}</div>
                </td>
                <td>${Number(n.is_read) === 1 ? '<span style="color:#16a34a;font-size:11.5px;font-weight:700;">READ</span>' : '<span style="color:#d97706;font-size:11.5px;font-weight:700;">UNREAD</span>'}</td>
                <td style="font-size:11.5px;color:#64748b;">${escHtml(String(n.created_at || '').slice(0, 16))}</td>
              </tr>
            `).join('');
          }
        }
      } catch (err) {}
    }

    document.getElementById('postAnnouncementForm')?.addEventListener('submit', async function(e) {
      e.preventDefault();
      const title = document.getElementById('annTitleInput')?.value.trim() || '';
      const priority = document.getElementById('annPrioritySelect')?.value || 'info';
      const body = document.getElementById('annBodyInput')?.value.trim() || '';
      const broadcast = Boolean(document.getElementById('annBroadcastCheck')?.checked);
      const btn = document.getElementById('postAnnouncementBtn');
      if (btn) btn.disabled = true;
      try {
        const res = await fetch(`${engine.API_BASE}notifications/announcements.php`, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'create', title, priority, body, broadcast })
        });
        const json = await res.json();
        showToast(json.message || 'Done.', json.status === 'success' ? 'success' : 'error');
        if (json.status === 'success') {
          this.reset();
          const chk = document.getElementById('annBroadcastCheck');
          if (chk) chk.checked = true;
          loadNotificationsAdmin();
        }
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    document.getElementById('sendDueAlertsBtn')?.addEventListener('click', async function() {
      const orig = this.textContent;
      this.disabled = true;
      this.textContent = 'Sending Alerts...';
      try {
        const res = await fetch(`${engine.API_BASE}notifications/send_due_alerts.php`, {
          method: 'POST',
          credentials: 'same-origin'
        });
        const json = await res.json();
        showToast(json.message || 'Due alerts processed.', json.status === 'success' ? 'success' : 'error');
        if (json.status === 'success') loadNotificationsAdmin();
      } finally {
        this.disabled = false;
        this.textContent = orig;
      }
    });

    document.getElementById('refreshNotifsAdminBtn')?.addEventListener('click', loadNotificationsAdmin);
    document.querySelectorAll('.admin-nav-btn[data-admin-view="notifications"]').forEach(btn => {
      btn.addEventListener('click', loadNotificationsAdmin);
    });

    loadNotificationsAdmin();
  }

  function initDeskServiceLogs() {
    const form = document.getElementById('deskServiceLogForm');
    if (!form) return;

    const monthEl = document.getElementById('deskLogsMonthInput');
    const filterTypeEl = document.getElementById('deskLogsTypeFilter');
    const serviceTypeEl = document.getElementById('deskServiceType');
    const borrowerIdEl = document.getElementById('deskBorrowerIdNo');
    const borrowerNameEl = document.getElementById('deskBorrowerName');
    const patronEl = document.getElementById('deskPatronType');
    const courseEl = document.getElementById('deskCourseCode');
    const loggedAtEl = document.getElementById('deskLoggedAt');
    const materialGroup = document.getElementById('deskMaterialFieldsGroup');
    const bookSelEl = document.getElementById('deskBookSelect');
    const lccEl = document.getElementById('deskLccClass');
    const colEl = document.getElementById('deskCollectionType');
    const qtyEl = document.getElementById('deskQuantity');
    const notesEl = document.getElementById('deskNotes');
    const tbody = document.getElementById('deskServiceLogsTbody');

    const localNowIso = () => {
      const d = new Date();
      const pad = n => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    };
    if (monthEl) monthEl.value = localNowIso().slice(0, 7);
    if (loggedAtEl) loggedAtEl.value = localNowIso();

    const serviceLabels = {
      inside_reading_books: 'Inside Reading (Books)',
      inside_reading_special: 'Inside Reading (Special Coll.)',
      e_library: 'E-Library Usage',
      periodical_usage: 'Periodical Usage',
      library_referral: 'Library Referral',
      school_id_validation: 'Validation of School ID',
      library_login: 'Library Log-In',
      library_card_application: 'Library Card Application'
    };

    function mapCourseTextToCode(courseText, patronType) {
      if (patronType === 'faculty') return 'FACULTY';
      if (patronType === 'staff') return 'STAFF';
      if (patronType === 'visitor') return 'VISITORS';
      if (patronType === 'grad_school') return 'GRAD.SCHOOL';
      const s = String(courseText || '').toUpperCase();
      if (s.includes('JOURNAL')) return 'BAJOURN';
      if (s.includes('EARLY CHILDHOOD') || s === 'BECE') return 'BECE';
      if (s.includes('ELEMENTARY') || s === 'BEE' || s === 'BEED') return 'BEE';
      if (s.includes('ENTREPREN') || s === 'BENT') return 'BENT';
      if (s.includes('BUSINESS ADMIN') || s === 'BSBA') return 'BSBA';
      if (s.includes('BUSINESS MGMT') || s.includes('BUSINESS MANAGEMENT') || s === 'BSBM') return 'BSBM';
      if (s.includes('COMPUTER SCIENCE') || s === 'BSCS') return 'BSCS';
      if (s.includes('SECONDARY') || s === 'BSE' || s === 'BSED') return 'BSE';
      if (s.includes('HOSPITALITY') || s === 'BSHM') return 'BSHM';
      if (s.includes('INFORMATION TECH') || s === 'BSIT') return 'BSIT';
      if (s.includes('OFFICE ADMIN') || s === 'BSOA') return 'BSOA';
      if (s.includes('PSYCHOLOGY') || s === 'BSPSYC') return 'BSPSYC';
      if (s.includes('TEACHER CERT') || s === 'TCP') return 'TCP';
      if (s.includes('GRAD')) return 'GRAD.SCHOOL';
      return 'BSIT';
    }

    function populateCatalogBooksForDesk() {
      if (!bookSelEl) return;
      const books = getBooksList().filter(b => b.status !== 'archived');
      const cur = bookSelEl.value;
      bookSelEl.innerHTML = '<option value="">-- Specify LCC & Collection Manually --</option>' +
        books.map(b => `<option value="${escHtml(b.id)}">${escHtml(b.id)} — ${escHtml(b.title)} (${escHtml(b.location || 'No Call #')})</option>`).join('');
      if (cur) bookSelEl.value = cur;
    }

    function toggleMaterialFields() {
      if (!materialGroup || !serviceTypeEl) return;
      const show = ['inside_reading_books', 'inside_reading_special'].includes(serviceTypeEl.value);
      materialGroup.style.display = show ? 'grid' : 'none';
    }
    serviceTypeEl?.addEventListener('change', toggleMaterialFields);
    toggleMaterialFields();

    patronEl?.addEventListener('change', function() {
      if (!courseEl) return;
      if (this.value === 'faculty') courseEl.value = 'FACULTY';
      else if (this.value === 'staff') courseEl.value = 'STAFF';
      else if (this.value === 'visitor') courseEl.value = 'VISITORS';
      else if (this.value === 'grad_school') courseEl.value = 'GRAD.SCHOOL';
      else if (['FACULTY', 'STAFF', 'VISITORS', 'GRAD.SCHOOL'].includes(courseEl.value)) courseEl.value = 'BSIT';
    });

    borrowerIdEl?.addEventListener('change', function() {
      const clean = this.value.replace(/[\s-]/g, '').toLowerCase();
      if (!clean || !Array.isArray(cachedStudents)) return;
      const stu = cachedStudents.find(s => String(s.student_number || '').replace(/[\s-]/g, '').toLowerCase() === clean);
      if (stu) {
        if (borrowerNameEl) borrowerNameEl.value = stu.full_name || '';
        const pt = stu.patron_type || 'student';
        if (patronEl) patronEl.value = pt;
        if (courseEl) courseEl.value = mapCourseTextToCode(stu.course, pt);
      }
    });

    bookSelEl?.addEventListener('change', function() {
      const b = getBooksList().find(x => x.id === this.value);
      if (!b) return;
      const callUp = String(b.location || '').toUpperCase().replace(/^(FIL|REF|CIRC|FIC)\s+/i, '');
      const ch = callUp.charAt(0);
      if (lccEl) {
        if (['U', 'V', 'W', 'X', 'Y', 'Z', 'I', 'O'].includes(ch)) lccEl.value = 'U,V,Z';
        else if (/^[A-HJ-T]$/.test(ch)) lccEl.value = ch;
        else lccEl.value = 'Q';
      }
      if (colEl) {
        if (b.collectionType === 'reference') colEl.value = 'R';
        else if (b.collectionType === 'filipiniana' || String(b.location || '').toUpperCase().startsWith('FIL')) colEl.value = 'F';
        else if (b.collectionType === 'fiction') colEl.value = 'Fic.';
        else colEl.value = b.isRoomUseOnly ? 'R' : 'C';
      }
    });

    async function loadDeskServiceLogs() {
      const engine = window.CvsuCirculationEngine;
      if (!engine || !engine.API_BASE) return;
      populateCatalogBooksForDesk();
      const params = {
        month: (monthEl && monthEl.value) ? monthEl.value : localNowIso().slice(0, 7)
      };
      if (filterTypeEl && filterTypeEl.value) {
        params.service_type = filterTypeEl.value;
      }
      const res = await engine.listServiceLogsRemote(params);
      if (!res.ok) {
        if (tbody) tbody.innerHTML = `<tr><td colspan="7" class="empty-cell">${escHtml(res.message || 'Could not load service logs.')}</td></tr>`;
        return;
      }

      const c = res.counts || {};
      const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = Number(v || 0); };
      setTxt('deskCountInsideBooks', c.inside_reading_books);
      setTxt('deskCountInsideSpecial', c.inside_reading_special);
      setTxt('deskCountELibrary', c.e_library);
      setTxt('deskCountPeriodicals', c.periodical_usage);
      setTxt('deskCountReferrals', c.library_referral);
      setTxt('deskCountIdValid', c.school_id_validation);
      setTxt('deskCountLogins', c.library_login);

      if (!tbody) return;
      if (!res.data || res.data.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty-cell">No service logs recorded for the selected month/filter.</td></tr>';
        return;
      }
      tbody.innerHTML = res.data.map(row => {
        const svc = serviceLabels[row.service_type] || row.service_type;
        const patronLabel = row.borrower_name
          ? `${escHtml(row.borrower_name)}${row.borrower_id_no ? ' (' + escHtml(row.borrower_id_no) + ')' : ''}`
          : (row.borrower_id_no ? escHtml(row.borrower_id_no) : escHtml(row.patron_type || 'student'));
        const matInfo = [
          row.book_title || row.book_code || '',
          row.lcc_class ? `LCC: ${row.lcc_class}` : '',
          row.collection_type ? `Sec: ${row.collection_type}` : ''
        ].filter(Boolean).join(' · ') || '—';
        return `
          <tr>
            <td style="font-size:12px;">${escHtml(row.logged_at)}</td>
            <td><strong>${escHtml(svc)}</strong></td>
            <td><div>${patronLabel}</div><div style="font-size:11px;color:#0f766e;font-weight:700;">${escHtml(row.course_code)}</div></td>
            <td style="font-size:12px;">${escHtml(matInfo)}</td>
            <td style="font-size:12px;color:#475569;">${escHtml(row.notes || '—')}</td>
            <td style="font-size:12px;">${escHtml(row.staff_name || 'Library Staff')}</td>
            <td><button type="button" class="btn-tbl-sm btn-del-desk-log" data-id="${Number(row.id)}" style="color:#dc2626;border-color:#fecaca;">Delete</button></td>
          </tr>
        `;
      }).join('');

      tbody.querySelectorAll('.btn-del-desk-log').forEach(btn => {
        btn.addEventListener('click', async function() {
          const ok = await askConfirmation('Remove Log Entry', 'Remove this library service log entry?', 'Remove');
          if (!ok) return;
          const delRes = await engine.deleteServiceLogRemote(Number(this.getAttribute('data-id')));
          showToast(delRes.message, delRes.ok ? 'success' : 'error');
          if (delRes.ok) loadDeskServiceLogs();
        });
      });
    }

    form.addEventListener('submit', async function(e) {
      e.preventDefault();
      const engine = window.CvsuCirculationEngine;
      if (!engine || !engine.API_BASE) return;
      const btn = document.getElementById('submitDeskServiceBtn');
      if (btn) btn.disabled = true;
      try {
        const res = await engine.logServiceRemote({
          serviceType: serviceTypeEl.value,
          borrowerIdNo: borrowerIdEl?.value.trim() || '',
          borrowerName: borrowerNameEl?.value.trim() || '',
          patronType: patronEl?.value || 'student',
          courseCode: courseEl?.value || 'BSIT',
          bookCode: bookSelEl?.value || '',
          lccClass: lccEl?.value || '',
          collectionType: colEl?.value || '',
          loggedAt: loggedAtEl?.value || '',
          quantity: Number(qtyEl?.value || 1),
          notes: notesEl?.value.trim() || ''
        });
        showToast(res.message, res.ok ? 'success' : 'error');
        if (res.ok) {
          if (borrowerIdEl) borrowerIdEl.value = '';
          if (borrowerNameEl) borrowerNameEl.value = '';
          if (notesEl) notesEl.value = '';
          if (qtyEl) qtyEl.value = '1';
          if (loggedAtEl) loggedAtEl.value = localNowIso();
          await loadDeskServiceLogs();
        }
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    document.getElementById('resetDeskServiceBtn')?.addEventListener('click', () => {
      form.reset();
      if (loggedAtEl) loggedAtEl.value = localNowIso();
      if (qtyEl) qtyEl.value = '1';
      toggleMaterialFields();
    });

    monthEl?.addEventListener('change', loadDeskServiceLogs);
    filterTypeEl?.addEventListener('change', loadDeskServiceLogs);
    document.getElementById('refreshDeskLogsBtn')?.addEventListener('click', loadDeskServiceLogs);
    document.querySelectorAll('.admin-nav-btn[data-admin-view="desk-logs"]').forEach(btn => {
      btn.addEventListener('click', loadDeskServiceLogs);
    });
  }
  render();
})();
