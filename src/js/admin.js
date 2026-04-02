// ════════════════════════════════════════════════════════════
// ADMIN.JS — Jaipuria Symposium 2026
// Team-code based flow — no school codes
// ════════════════════════════════════════════════════════════

const SUPABASE_URL      = 'https://tkvrukemedlxjxrlzvhe.supabase.co'
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRrdnJ1a2VtZWRseGp4cmx6dmhlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI3OTA5MDIsImV4cCI6MjA4ODM2NjkwMn0.OjbL8UM8UsKjcPihNcLBEu-Ka9KLSVGD36Vh7OsZ80s'

// Expose inline-onclick handlers to global scope
window.handleAllotTeam   = handleAllotTeam
window.autofillTeamCode  = autofillTeamCode

let supabase      = null
let allSchools    = []
let allTeams      = {}
let adminRole     = null
let activeFilter  = 'all'
let searchQuery   = ''
let modalSchoolId = null
let realtimeSub   = null

const COMMITTEE_LABELS = {
  ERT: 'Economic Round Table',
  SHC: 'Social & Humanitarian Council',
  TIF: 'Tech & Innovation Forum',
  PCC: 'Political & Cultural Council',
}

async function initSupabase() {
  try {
    const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm')
    supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  } catch (e) { console.warn('Supabase init failed:', e.message) }
}

// ════════════════════════════════════════
// BOOT
// ════════════════════════════════════════
document.addEventListener('DOMContentLoaded', async () => {
  await initSupabase()

  // ───── BASIC ACTIONS ─────

  const logoutBtn = document.getElementById('logout-btn')
  if (logoutBtn) logoutBtn.addEventListener('click', handleLogout)

  const searchInput = document.getElementById('search-input')
  if (searchInput) searchInput.addEventListener('input', onSearch)

  document.querySelectorAll('.filter-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter-tab').forEach(b => b.classList.remove('active'))
      btn.classList.add('active')
      activeFilter = btn.dataset.filter
      renderSchoolsList()
    })
  })

  // ───── MODAL ─────

  const modalClose = document.getElementById('modal-close')
  if (modalClose) modalClose.addEventListener('click', closeModal)

  const schoolModal = document.getElementById('school-modal')
  if (schoolModal) {
    schoolModal.addEventListener('click', e => {
      if (e.target === e.currentTarget) closeModal()
    })
  }

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeModal()
  })

  // ───── EXPORT MODAL ─────

  const exportBtn   = document.getElementById('export-excel-btn')
  const exportModal = document.getElementById('export-modal')
  const exportClose = document.getElementById('export-modal-close')

  if (exportBtn && exportModal) {
    exportBtn.addEventListener('click', () => exportModal.classList.add('open'))
  }

  if (exportClose && exportModal) {
    exportClose.addEventListener('click', () => exportModal.classList.remove('open'))
  }

  if (exportModal) {
    exportModal.addEventListener('click', e => {
      if (e.target === e.currentTarget) exportModal.classList.remove('open')
    })
  }

  document.querySelectorAll('.export-option-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const type    = btn.dataset.export
      const labelEl = btn.querySelector('.export-option-label')
      const orig    = labelEl.textContent

      btn.classList.add('exporting')
      labelEl.textContent = 'Generating...'

      try {
        runExport(type)
      } catch (e) {
        console.error('Export error:', e)
        alert('Export failed.')
      } finally {
        btn.classList.remove('exporting')
        labelEl.textContent = orig
        exportModal?.classList.remove('open')
      }
    })
  })

  // ───── NOTIFICATIONS ─────

  const notifBell  = document.getElementById('notif-bell-btn')
  const notifClose = document.getElementById('notif-panel-close')

  if (notifBell) {
    notifBell.addEventListener('click', async () => {
      notifPanelOpen = !notifPanelOpen
      const panel = document.getElementById('notif-panel')
      if (!panel) return

      panel.style.display = notifPanelOpen ? 'flex' : 'none'

      if (notifPanelOpen) {
        await loadNotifications()
        await markAllRead()
      }
    })
  }

  if (notifClose) {
    notifClose.addEventListener('click', () => {
      notifPanelOpen = false
      const panel = document.getElementById('notif-panel')
      if (panel) panel.style.display = 'none'
    })
  }

  document.addEventListener('click', e => {
    if (!notifPanelOpen) return

    const panel = document.getElementById('notif-panel')
    const bell  = document.getElementById('notif-bell-btn')

    if (!panel || !bell) return

    if (!panel.contains(e.target) && !bell.contains(e.target)) {
      notifPanelOpen = false
      panel.style.display = 'none'
    }
  })

  // ───── INITIAL LOAD ─────

  try {
    await loadAll()
    setupRealtime()
    setupNotifRealtime()
    pollUnreadCount()

    document.getElementById('admin-loading').style.display = 'none'
    document.getElementById('admin-main').style.display = 'block'
  } catch (err) {
    console.error(err)
    showLoadError('Failed to load admin data.')
  }
})

// ════════════════════════════════════════
// LOAD ALL DATA
// ════════════════════════════════════════
async function loadAll() {
  try {
    const { data: schools, error: sErr } = await supabase
      .from('schools').select('*').order('created_at', { ascending: false })
    if (sErr) throw sErr
    allSchools = schools || []

    const { data: teams, error: tErr } = await supabase
      .from('teams').select('*').order('team_number', { ascending: true })
    if (tErr) throw tErr

    allTeams = {}
    ;(teams || []).forEach(t => {
      if (!allTeams[t.school_id]) allTeams[t.school_id] = []
      allTeams[t.school_id].push(t)
    })

    updateStats()
    renderSchoolsList()
  } catch (err) { console.error('Load error:', err) }
}

// ════════════════════════════════════════
// STATS — confirmed = all teams coded
// ════════════════════════════════════════
function updateStats() {
  const total        = allSchools.length
  const local        = allSchools.filter(s => s.location_type === 'local').length
  const outstation   = allSchools.filter(s => s.location_type === 'outstation').length
  const confirmed    = allSchools.filter(s => isSchoolConfirmed(s.id)).length
  const pending      = total - confirmed
  const participants = Object.values(allTeams).flat().length * 3

  setText('stat-total',        total)
  setText('stat-local',        local)
  setText('stat-outstation',   outstation)
  setText('stat-confirmed',    confirmed)
  setText('stat-pending',      pending)
  setText('stat-participants', participants)
}

// A school is confirmed only when ALL its teams have a team code sent
function isSchoolConfirmed(schoolId) {
  const teams = allTeams[schoolId] || []
  if (teams.length === 0) return false
  return teams.every(t => t.team_code && t.team_code_sent)
}

// ════════════════════════════════════════
// FILTER + SEARCH + RENDER
// ════════════════════════════════════════
function onSearch(e) {
  searchQuery = e.target.value.trim().toLowerCase()
  renderSchoolsList()
}

function getFilteredSchools() {
  return allSchools.filter(s => {
    const confirmed = isSchoolConfirmed(s.id)
    if (activeFilter === 'local'      && s.location_type !== 'local')      return false
    if (activeFilter === 'outstation' && s.location_type !== 'outstation') return false
    if (activeFilter === 'pending'    && confirmed)                        return false
    if (activeFilter === 'confirmed'  && !confirmed)                       return false
    if (searchQuery) {
      const teamCodes = (allTeams[s.id] || []).map(t => t.team_code || '').join(' ')
      const hay = [s.school_name, s.city, s.teacher_in_charge_name, s.email, teamCodes]
        .join(' ').toLowerCase()
      if (!hay.includes(searchQuery)) return false
    }
    return true
  })
}

function renderSchoolsList() {
  const filtered    = getFilteredSchools()
  const locals      = filtered.filter(s => s.location_type === 'local')
  const outstations = filtered.filter(s => s.location_type === 'outstation')
  setText('local-count',      `${locals.length}`)
  setText('outstation-count', `${outstations.length}`)
  renderColumn('local-list',      locals)
  renderColumn('outstation-list', outstations)
}

function renderColumn(containerId, schools) {
  const container = document.getElementById(containerId)
  if (schools.length === 0) {
    container.innerHTML = `<div class="column-empty">No schools here yet.</div>`
    return
  }
  container.innerHTML = schools.map(school => {
    const teams        = allTeams[school.id] || []
    const confirmed    = isSchoolConfirmed(school.id)
    const codedCount   = teams.filter(t => t.team_code && t.team_code_sent).length
    const participants = teams.length * 3

    return `
      <div class="school-card ${confirmed ? 'confirmed' : 'pending'}" data-id="${school.id}" role="button" tabindex="0">
        <div class="school-card-top">
          <div class="school-card-name">${esc(school.school_name)}</div>
          <span class="school-card-status ${confirmed ? 'confirmed' : 'pending'}">
            ${confirmed ? 'Confirmed' : 'Pending'}
          </span>
        </div>
        <div class="school-card-bottom">
          <div class="school-card-meta">
            <span class="school-card-meta-item">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
              ${esc(school.city)}
            </span>
            <span class="school-card-meta-item">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>
              ${participants} participant${participants !== 1 ? 's' : ''}
            </span>
            <span class="school-card-meta-item">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
              ${codedCount}/${teams.length} team${teams.length !== 1 ? 's' : ''} coded
            </span>
          </div>
        </div>
      </div>`
  }).join('')

  container.querySelectorAll('.school-card').forEach(card => {
    const id = card.dataset.id
    card.addEventListener('click',   () => openModal(id))
    card.addEventListener('keydown', e => { if (e.key === 'Enter') openModal(id) })
  })
}

// ════════════════════════════════════════
// MODAL — open
// ════════════════════════════════════════
function openModal(schoolId) {
  const school = allSchools.find(s => s.id === schoolId)
  if (!school) return

  modalSchoolId = schoolId
  const teams   = allTeams[schoolId] || []

  document.getElementById('modal-location-tag').textContent =
    school.location_type === 'local' ? '📍 Lucknow (Local)' : '✈️ Outstation'

  setText('modal-school-name', school.school_name)
  setText('modal-city', `${school.city}${school.address_line_2 ? ', ' + school.address_line_2 : ''}`)

  hideModalToast()

  const addr = [school.address_line_1, school.address_line_2, school.city].filter(Boolean).join(', ')
  setText('modal-tic-name',     school.teacher_in_charge_name)
  setText('modal-tic-phone',    school.teacher_in_charge_phone)
  setText('modal-tic-email',    school.email)
  setText('modal-escort-name',  school.escort_teacher_name)
  setText('modal-escort-phone', school.escort_teacher_phone)
  setText('modal-address',      addr)
  setText('modal-reg-date',     formatDate(school.created_at))

  renderModalTeams(teams)

  document.getElementById('school-modal').style.display = 'flex'
  document.body.style.overflow = 'hidden'
}

// ════════════════════════════════════════
// RENDER TEAMS — preferences + allot
// ════════════════════════════════════════
function renderModalTeams(teams) {
  const countEl      = document.getElementById('modal-teams-count')
  const listEl       = document.getElementById('modal-teams-list')
  const participants = teams.length * 3
  const codedCount   = teams.filter(t => t.team_code && t.team_code_sent).length

  countEl.textContent = `${teams.length} team${teams.length !== 1 ? 's' : ''} · ${participants} participant${participants !== 1 ? 's' : ''} · ${codedCount}/${teams.length} coded`

  if (teams.length === 0) {
    listEl.innerHTML = `<p style="color:var(--silver-mist);font-size:13px;font-family:var(--font-ui);text-align:center;padding:20px 0;">No teams registered.</p>`
    return
  }

  listEl.innerHTML = teams.map(team => {
    const allotted = team.committee
    const codeSent = team.team_code_sent
    const teamCode = team.team_code || ''
    const pref1    = team.preference_1 || '—'
    const pref2    = team.preference_2 || '—'
    const pref3    = team.preference_3 || '—'

    return `
      <div class="modal-team-card" id="team-card-${team.id}">

        <!-- Header row -->
        <div class="modal-team-header">
          <span class="modal-team-num">Team ${team.team_number}</span>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            ${allotted
              ? `<span class="modal-team-badge allotted">${esc(allotted)} — ${esc(COMMITTEE_LABELS[allotted] || allotted)}</span>`
              : `<span class="modal-team-badge not-allotted">Not allotted</span>`}
            ${codeSent
              ? `<span class="modal-team-badge code-sent">✓ ${esc(teamCode)}</span>`
              : `<span class="modal-team-badge code-pending">Code pending</span>`}
          </div>
        </div>

        <!-- Preferences -->
        <div class="modal-team-prefs">
          <span class="modal-team-pref-label">Preferences</span>
          <span class="modal-team-pref"><span class="pref-rank">1st</span> <strong>${pref1}</strong></span>
          <span class="modal-team-pref"><span class="pref-rank">2nd</span> <strong>${pref2}</strong></span>
          <span class="modal-team-pref"><span class="pref-rank">3rd</span> <strong>${pref3}</strong></span>
        </div>

        <!-- Participants -->
        <div class="modal-participants">
          ${[1, 2, 3].map(p => `
            <div class="modal-participant-row">
              <span class="modal-participant-name">${esc(team[`participant_${p}_name`])}</span>
              <span class="modal-participant-class">Class ${esc(team[`participant_${p}_class`])}</span>
            </div>`).join('')}
        </div>

        <!-- Allot row -->
        <div class="modal-team-allot">
          <div class="modal-team-allot-row">
            <div class="select-wrap" style="flex:1;min-width:160px;">
              <select class="admin-code-input" id="allot-council-${team.id}" style="width:100%;font-size:13px;">
                <option value="" disabled ${!allotted ? 'selected' : ''}>Allot council…</option>
                <option value="ERT" ${allotted==='ERT'?'selected':''}>ERT — Economic Round Table</option>
                <option value="SHC" ${allotted==='SHC'?'selected':''}>SHC — Social & Humanitarian</option>
                <option value="TIF" ${allotted==='TIF'?'selected':''}>TIF — Tech & Innovation</option>
                <option value="PCC" ${allotted==='PCC'?'selected':''}>PCC — Political & Cultural</option>
              </select>
            </div>
            <div class="admin-input-wrap" style="flex:1;min-width:150px;">
              <input
                class="admin-code-input mono"
                type="text"
                id="allot-code-${team.id}"
                placeholder="Team code e.g. JS-T0001"
                value="${esc(teamCode)}"
                maxlength="12"
                autocomplete="off"
                style="width:100%;"
              />
              <button class="code-autofill-btn" title="Auto-generate team code"
                onclick="autofillTeamCode('${team.id}')">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M23 4v6h-6"/><path d="M1 20v-6h6"/>
                  <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
                </svg>
              </button>
            </div>
            <button class="btn btn-primary allot-btn" style="font-size:12px;padding:9px 18px;white-space:nowrap;"
              id="allot-btn-${team.id}"
              onclick="handleAllotTeam('${team.id}','${esc(school_email_for(team.id))}')">
              ${codeSent ? 'Update' : 'Allot & Send'}
            </button>
          </div>
          <div class="form-error" id="err-allot-${team.id}" style="margin-top:4px;"></div>
          ${codeSent
            ? `<p class="allot-sent-note">✓ Sent${team.team_code_sent_at ? ' · ' + formatDate(team.team_code_sent_at) : ''}</p>`
            : ''}
        </div>
      </div>`
  }).join('')
}

function school_email_for(teamId) {
  for (const sid in allTeams) {
    if (allTeams[sid].find(t => t.id === teamId)) {
      return allSchools.find(s => s.id === sid)?.email || ''
    }
  }
  return ''
}

// ════════════════════════════════════════
// ALLOT TEAM COUNCIL + CODE + SEND EMAIL
// ════════════════════════════════════════
async function handleAllotTeam(teamId, schoolEmail) {
  const councilEl = document.getElementById(`allot-council-${teamId}`)
  const codeEl    = document.getElementById(`allot-code-${teamId}`)
  const errEl     = document.getElementById(`err-allot-${teamId}`)
  const btn       = document.getElementById(`allot-btn-${teamId}`)
  const council   = councilEl?.value
  const teamCode  = codeEl?.value.trim().toUpperCase()

  errEl.textContent = ''
  errEl.classList.remove('visible')

  if (!council) {
    errEl.textContent = 'Please select a council to allot.'
    errEl.classList.add('visible'); return
  }
  if (!teamCode) {
    errEl.textContent = 'Please enter a team code.'
    errEl.classList.add('visible'); return
  }
  if (teamCode.length < 4) {
    errEl.textContent = 'Team code must be at least 4 characters.'
    errEl.classList.add('visible'); return
  }

  const allTeamsList = Object.values(allTeams).flat()
  const existing     = allTeamsList.find(t => t.team_code === teamCode && t.id !== teamId)
  if (existing) {
    errEl.textContent = `Code "${teamCode}" already used by another team.`
    errEl.classList.add('visible'); return
  }

  const originalLabel = btn?.textContent?.trim()
  if (btn) { btn.disabled = true; btn.textContent = 'Saving…' }

  try {
    // 1. Allot via RPC
    const { data, error } = await supabase.rpc('allot_team_council', {
      p_team_id:   teamId,
      p_committee: council,
      p_team_code: teamCode,
    })
    if (error) throw error
    if (!data?.success) throw new Error(data?.error || 'Failed to allot')

    const schoolId = data.school_id

    // 2. Capture team data BEFORE mutation
    const team = Object.values(allTeams).flat().find(t => t.id === teamId)

    // 3. Update local state
    const idx = (allTeams[schoolId] || []).findIndex(t => t.id === teamId)
    if (idx !== -1) {
      allTeams[schoolId][idx] = {
        ...allTeams[schoolId][idx],
        committee:         council,
        team_code:         teamCode,
        team_code_sent:    true,
        team_code_sent_at: new Date().toISOString(),
      }
    }

    // 4. Update school status locally
    const schoolIdx = allSchools.findIndex(s => s.id === schoolId)
    if (schoolIdx !== -1) {
      allSchools[schoolIdx].status = isSchoolConfirmed(schoolId) ? 'confirmed' : 'pending'
    }

    // 5. Send team code email
    try {
      const school = allSchools.find(s => s.id === schoolId)

      const emailRes = await fetch(`${SUPABASE_URL}/functions/v1/school-code-send`, {
        method: 'POST',
        headers: {
          'Content-Type':  'application/json',
          'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
        },
        body: JSON.stringify({
          email:        school?.email || schoolEmail,
          ticName:      school?.teacher_in_charge_name || '',
          schoolName:   school?.school_name || '',
          teamNumber:   team?.team_number || '',
          teamCode,
          council,
          councilLabel: COMMITTEE_LABELS[council] || council,
          p1Name:       team?.participant_1_name || '',
          p2Name:       team?.participant_2_name || '',
          p3Name:       team?.participant_3_name || '',
          preference_1: team?.preference_1 || '',
          preference_2: team?.preference_2 || '',
          preference_3: team?.preference_3 || '',
          loginUrl:     'https://jaipuriasymposium.org/login.html',
        }),
      })

      const emailJson = await emailRes.json()
      console.log('Email send status:', emailRes.status, emailJson)

      if (!emailRes.ok) {
        console.warn('Email failed:', emailJson)
      }

    } catch (emailErr) {
      console.warn('Team code email failed (non-fatal):', emailErr.message)
    }

    // 6. Re-render
    renderModalTeams(allTeams[modalSchoolId] || [])
    updateStats()
    renderSchoolsList()
    showModalToast(`✓ Team ${teamCode} allotted to ${council}`, 'success')

  } catch (err) {
    errEl.textContent = err.message
    errEl.classList.add('visible')
    if (btn) { btn.disabled = false; btn.textContent = originalLabel || 'Allot & Send' }
  }
}

function autofillTeamCode(teamId) {
  const allTeamsList = Object.values(allTeams).flat()
  const usedNums = allTeamsList
    .map(t => t.team_code)
    .filter(c => c && /^JS-T\d+$/.test(c))
    .map(c => parseInt(c.replace('JS-T', ''), 10))
    .filter(n => !isNaN(n))
  const next = usedNums.length > 0 ? Math.max(...usedNums) + 1 : 1
  const code = 'JS-T' + String(next).padStart(4, '0')
  const el   = document.getElementById(`allot-code-${teamId}`)
  if (el) { el.value = code; el.focus() }
}

// ════════════════════════════════════════
// MODAL — close
// ════════════════════════════════════════
function closeModal() {
  document.getElementById('school-modal').style.display = 'none'
  document.body.style.overflow = ''
  modalSchoolId = null
}

// ════════════════════════════════════════
// REALTIME
// ════════════════════════════════════════
function setupRealtime() {
  if (realtimeSub) supabase.removeChannel(realtimeSub)
  realtimeSub = supabase.channel('admin-schools-watch')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'schools' }, (payload) => {
      if (payload.eventType === 'INSERT') {
        allSchools.unshift(payload.new); updateStats(); renderSchoolsList()
      } else if (payload.eventType === 'UPDATE') {
        const idx = allSchools.findIndex(s => s.id === payload.new.id)
        if (idx !== -1) allSchools[idx] = { ...allSchools[idx], ...payload.new }
        updateStats(); renderSchoolsList()
      } else if (payload.eventType === 'DELETE') {
        allSchools = allSchools.filter(s => s.id !== payload.old.id)
        updateStats(); renderSchoolsList()
      }
    })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'teams' }, (payload) => {
      const t = payload.new
      if (!allTeams[t.school_id]) allTeams[t.school_id] = []
      allTeams[t.school_id].push(t)
      updateStats(); renderSchoolsList()
    })
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'teams' }, async (payload) => {
      const teamId = payload.new.id
      const { data: freshTeam } = await supabase.from('teams').select('*').eq('id', teamId).maybeSingle()
      if (!freshTeam) return
      const sid = freshTeam.school_id
      if (!allTeams[sid]) allTeams[sid] = []
      const idx = allTeams[sid].findIndex(x => x.id === teamId)
      if (idx !== -1) allTeams[sid][idx] = freshTeam
      else allTeams[sid].push(freshTeam)
      if (modalSchoolId === sid) renderModalTeams(allTeams[sid])
      updateStats(); renderSchoolsList()
    })
    .subscribe()
}

// ════════════════════════════════════════
// LOGOUT
// ════════════════════════════════════════
async function handleLogout() {
  const btn = document.getElementById('logout-btn')
  btn.disabled = true
  if (realtimeSub) supabase.removeChannel(realtimeSub)
  await supabase.auth.signOut()
  window.location.replace('login.html')
}

// ════════════════════════════════════════
// UI HELPERS
// ════════════════════════════════════════
function showModalToast(msg, type = 'success') {
  const el = document.getElementById('modal-toast')
  el.textContent   = msg
  el.className     = `modal-toast ${type}`
  el.style.display = 'block'
  el.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  if (type === 'success') setTimeout(hideModalToast, 4000)
}

function hideModalToast() {
  document.getElementById('modal-toast').style.display = 'none'
}

function showLoadError(msg) {
  document.getElementById('admin-loading').innerHTML = `
    <div style="text-align:center;padding:40px;">
      <p style="color:#f87171;font-family:var(--font-ui);font-size:15px;">${esc(msg)}</p>
      <a href="login.html" style="color:var(--chamber-gold);font-family:var(--font-ui);font-size:13px;margin-top:12px;display:inline-block;">← Back to Login</a>
    </div>`
}

function setText(id, val) {
  const el = document.getElementById(id)
  if (el) el.textContent = val ?? '—'
}

function formatDate(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: true,
  })
}

function esc(str) {
  if (!str) return ''
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')
}

// ════════════════════════════════════════
// EXPORT TO EXCEL
// ════════════════════════════════════════
function runExport(type) {
  if (COMMITTEE_LABELS[type]) exportByCouncil(type)
  else                        exportSchools(type)
}

function exportSchools(filter) {
  let schools   = allSchools
  let sheetName = 'All Schools'
  let fileName  = 'JS2026_All_Schools'

  if (filter === 'local') {
    schools   = allSchools.filter(s => s.location_type === 'local')
    sheetName = 'Lucknow Schools'
    fileName  = 'JS2026_Lucknow_Schools'
  } else if (filter === 'outstation') {
    schools   = allSchools.filter(s => s.location_type === 'outstation')
    sheetName = 'Outstation Schools'
    fileName  = 'JS2026_Outstation_Schools'
  }

  if (!schools.length) { alert('No data to export.'); return }

  const SCHOOL_COLS = [
    'S.No', 'School Name', 'Teacher-in-Charge', 'TIC Phone',
    'Escort Teacher', 'Escort Phone', 'Email', 'City', 'Type',
    'Status', 'Registered On',
  ]
  const TEAM_COLS = [
    'Team #', 'Team Code', 'Code Sent?', 'Allotted Council',
    'Pref 1', 'Pref 2', 'Pref 3',
    'Participant 1', 'Class',
    'Participant 2', 'Class ',
    'Participant 3', 'Class  ',
  ]

  const aoa    = [[...SCHOOL_COLS, ...TEAM_COLS]]
  const merges = []
  let sNo      = 1
  let rowIdx   = 1

  schools.forEach(school => {
    const teams     = allTeams[school.id] || []
    const teamRows  = teams.length > 0 ? teams : [null]
    const startRow  = rowIdx
    const confirmed = isSchoolConfirmed(school.id)

    teamRows.forEach((team, ti) => {
      const schoolPart = ti === 0 ? [
        sNo,
        school.school_name             || '',
        school.teacher_in_charge_name  || '',
        school.teacher_in_charge_phone || '',
        school.escort_teacher_name     || '',
        school.escort_teacher_phone    || '',
        school.email                   || '',
        school.city                    || '',
        school.location_type === 'local' ? 'Lucknow' : 'Outstation',
        confirmed ? 'Confirmed' : 'Pending',
        school.created_at
          ? new Date(school.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
          : '',
      ] : new Array(SCHOOL_COLS.length).fill('')

      const teamPart = team ? [
        team.team_number         || (ti + 1),
        team.team_code           || '',
        team.team_code_sent      ? 'Yes' : 'No',
        team.committee           || 'Not allotted',
        team.preference_1        || '',
        team.preference_2        || '',
        team.preference_3        || '',
        team.participant_1_name  || '',
        team.participant_1_class || '',
        team.participant_2_name  || '',
        team.participant_2_class || '',
        team.participant_3_name  || '',
        team.participant_3_class || '',
      ] : new Array(TEAM_COLS.length).fill('')

      aoa.push([...schoolPart, ...teamPart])
      rowIdx++
    })

    if (teamRows.length > 1) {
      for (let c = 0; c < SCHOOL_COLS.length; c++)
        merges.push({ s: { r: startRow, c }, e: { r: rowIdx - 1, c } })
    }
    sNo++
  })

  const wb = XLSX.utils.book_new()
  const ws = XLSX.utils.aoa_to_sheet(aoa)
  ws['!merges'] = merges
  ws['!cols']   = autoColWidths(aoa)
  ws['!freeze'] = { xSplit: 0, ySplit: 1 }
  XLSX.utils.book_append_sheet(wb, ws, sheetName.substring(0, 31))
  XLSX.writeFile(wb, fileName + '_' + today() + '.xlsx')
}

function exportByCouncil(council) {
  const COLS = [
    'S.No', 'School Name', 'Email', 'City', 'Team #', 'Team Code',
    'Pref 1', 'Pref 2', 'Pref 3',
    'Participant 1', 'Class',
    'Participant 2', 'Class ',
    'Participant 3', 'Class  ',
  ]
  const aoa = [COLS]
  let sNo   = 1

  allSchools.forEach(school => {
    const teams = (allTeams[school.id] || []).filter(t => t.committee === council)
    teams.forEach(team => {
      aoa.push([
        sNo++,
        school.school_name       || '',
        school.email             || '',
        school.city              || '',
        team.team_number         || '',
        team.team_code           || '',
        team.preference_1        || '',
        team.preference_2        || '',
        team.preference_3        || '',
        team.participant_1_name  || '',
        team.participant_1_class || '',
        team.participant_2_name  || '',
        team.participant_2_class || '',
        team.participant_3_name  || '',
        team.participant_3_class || '',
      ])
    })
  })

  if (aoa.length <= 1) { alert('No teams allotted to ' + council + ' yet.'); return }

  const wb = XLSX.utils.book_new()
  const ws = XLSX.utils.aoa_to_sheet(aoa)
  ws['!cols']   = autoColWidths(aoa)
  ws['!freeze'] = { xSplit: 0, ySplit: 1 }
  XLSX.utils.book_append_sheet(wb, ws, council)
  XLSX.writeFile(wb, 'JS2026_Council_' + council + '_' + today() + '.xlsx')
}

function autoColWidths(aoa) {
  if (!aoa.length) return []
  return Array.from({ length: aoa[0].length }, (_, c) => ({
    wch: Math.min(40, Math.max(8, ...aoa.map(r => String(r[c] == null ? '' : r[c]).length)) + 2)
  }))
}

function today() {
  const d = new Date()
  return String(d.getDate()).padStart(2, '0') + '-' +
         String(d.getMonth() + 1).padStart(2, '0') + '-' + d.getFullYear()
}

// ════════════════════════════════════════
// NOTIFICATIONS
// ════════════════════════════════════════
let allNotifications = []
let notifPanelOpen   = false

async function loadNotifications() {
  const body = document.getElementById('notif-panel-body')
  body.innerHTML = '<div class="notif-empty" style="color:var(--silver-mist)">Loading…</div>'
  const { data, error } = await supabase
    .from('team_edit_notifications').select('*')
    .order('created_at', { ascending: false }).limit(50)
  if (error) {
    body.innerHTML = `<div class="notif-empty" style="color:#f87171">Failed to load: ${esc(error.message)}</div>`
    return
  }
  allNotifications = data || []
  renderNotifications()
}

function renderNotifications() {
  const body = document.getElementById('notif-panel-body')
  if (!allNotifications.length) {
    body.innerHTML = '<div class="notif-empty">No team edits yet.</div>'
    return
  }
  const fieldLabels = {
    participant_1_name:  'P1 Name',  participant_1_class: 'P1 Class',
    participant_2_name:  'P2 Name',  participant_2_class: 'P2 Class',
    participant_3_name:  'P3 Name',  participant_3_class: 'P3 Class',
  }
  body.innerHTML = allNotifications.map(n => {
    const changeRows = Object.entries(n.changes || {}).map(([field, { old: o, new: nv }]) => `
      <div class="notif-change-row">
        <span class="notif-change-field">${fieldLabels[field] || field}</span>
        <span class="notif-change-old">${esc(o) || '—'}</span>
        <span class="notif-change-arrow">→</span>
        <span class="notif-change-new">${esc(nv) || '—'}</span>
      </div>`).join('')
    return `
      <div class="notif-item ${n.is_read ? '' : 'unread'}">
        <div class="notif-item-top">
          <div style="display:flex;align-items:flex-start;gap:8px;">
            ${!n.is_read ? '<div class="notif-unread-dot"></div>' : '<div style="width:7px;flex-shrink:0;"></div>'}
            <span class="notif-item-school">${esc(n.school_name)}</span>
          </div>
          <span class="notif-item-time">${formatTimeAgo(n.created_at)}</span>
        </div>
        <div class="notif-item-meta">
          Team ${n.team_number} · ${esc(n.committee || '—')} · by ${esc(n.changed_by)}
        </div>
        <div class="notif-changes">${changeRows}</div>
      </div>`
  }).join('')
}

async function markAllRead() {
  const unreadIds = allNotifications.filter(n => !n.is_read).map(n => n.id)
  if (!unreadIds.length) return
  await supabase.from('team_edit_notifications').update({ is_read: true }).in('id', unreadIds)
  allNotifications.forEach(n => { n.is_read = true })
  setBadge(0)
  if (notifPanelOpen) renderNotifications()
}

async function pollUnreadCount() {
  const { count, error } = await supabase
    .from('team_edit_notifications').select('*', { count: 'exact', head: true }).eq('is_read', false)
  if (error) console.warn('pollUnreadCount error:', error.message)
  else setBadge(count || 0)
}

function setBadge(count) {
  const badge = document.getElementById('notif-badge')
  const bell  = document.getElementById('notif-bell-btn')
  if (count > 0) {
    badge.textContent = count > 99 ? '99+' : count
    badge.style.display = 'flex'
    bell.classList.add('has-unread')
  } else {
    badge.style.display = 'none'
    bell.classList.remove('has-unread')
  }
}

function setupNotifRealtime() {
  supabase.channel('admin-notif-watch')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'team_edit_notifications' }, (payload) => {
      allNotifications.unshift(payload.new)
      if (notifPanelOpen) { renderNotifications(); markAllRead() }
      else pollUnreadCount()
    })
    .subscribe((status, err) => { if (err) console.warn('Notif realtime error:', err.message) })
}

function formatTimeAgo(iso) {
  const diff = Date.now() - new Date(iso).getTime()
  const m = Math.floor(diff / 60000)
  if (m < 1)  return 'just now'
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}