// The two FS (field staff) pages — FS Employee and FS Employee Status — share
// one list page and one sectioned form page; this is everything that differs.
const fmtDate = (v) => (v ? v.split('-').reverse().join('/') : '')
const yesNo = (v) => (v === 'Y' ? 'Yes' : 'No')
const pill = (r) => r.fs_emp_active === 'Y'

// Period of a previous-experience row as the format it was entered in (Date, Month or Year).
function periodText(r) {
  if (!r.from_dt || !r.to_dt) return '—'
  if (r.date_format === 'Y') return `${r.from_dt.slice(0, 4)} – ${r.to_dt.slice(0, 4)}`
  if (r.date_format === 'M') {
    const m = (d) => new Date(`${d.slice(0, 7)}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })
    return `${m(r.from_dt)} – ${m(r.to_dt)}`
  }
  return `${fmtDate(r.from_dt)} – ${fmtDate(r.to_dt)}`
}

export const FS_KINDS = {
  // Rig Personnel > FS Employee. Same record and form as the old Masters page, with the page's own right and endpoint. An employee is made from an applicant
  // (Make Employee), so there is no "new" and no delete here.
  employee: {
    schemaKey: 'fs-employees',
    menuKey: 'hr.fs_employee',
    apiBase: '/api/hr/fs-employee-records/',
    noCreate: true,
    paged: true,
    title: 'FS Employee',
    listPath: '/rig-personnel/fs-employee',
    editPath: (id) => `/rig-personnel/fs-employee/${id}`,
    idOf: (r) => r.fs_emp_id,
    nameOf: (r) => r.full_name,
    searchPlaceholder: 'Name, staff no., rank or rig…',
    other: 'status',
    columns: [
      { label: 'Name', render: (r) => r.full_name, bold: true },
      { label: 'Staff No.', render: (r) => r.fs_emp_staff_id ?? '—' },
      { label: 'Rank', render: (r) => r.rank_name },
      { label: 'Category', render: (r) => r.fs_category_name },
      { label: 'Rig', render: (r) => r.rig_name || '—' },
    ],
    activeOf: pill,
    details: [
      ['Employee Type', (r) => r.emp_type_name],
      ['Date of Joining', (r) => fmtDate(r.fs_emp_doj)],
      ['Hire Date', (r) => fmtDate(r.hire_dt)],
      ['Date of Leaving', (r) => fmtDate(r.fs_emp_dol)],
      ['Temporary', (r) => yesNo(r.fs_emp_temporary)],
      ['Key Personnel', (r) => yesNo(r.key_personnel)],
      ['Mobile', (r) => r.fs_emp_mobile_no],
      ['Official Email', (r) => r.fs_emp_email_official],
    ],
  },
  // Rig Personnel > FS Employee Status.
  status: {
    schemaKey: 'fs-emp-cur-status',
    menuKey: 'hr.fs_emp_status',
    apiBase: '/api/hr/fs-employee-status/',
    paged: true,
    title: 'FS Employee Status',
    newLabel: 'New FS Employee Status',
    listPath: '/rig-personnel/fs-employee-status',
    editPath: (id) => `/rig-personnel/fs-employee-status/${id}`,
    newPath: '/rig-personnel/fs-employee-status/new',
    idOf: (r) => r.fs_emp,
    nameOf: (r) => r.fs_emp_name,
    searchPlaceholder: 'Name, rank or rig…',
    other: 'employee',
    columns: [
      { label: 'Employee', render: (r) => r.fs_emp_name, bold: true },
      { label: 'Rank', render: (r) => r.rank_name },
      { label: 'Category', render: (r) => r.fs_category_name },
      { label: 'Service', render: (r) => `${r.serv_type_name} · ${r.serv_subtype_name}` },
      { label: 'Rig', render: (r) => r.rig_name || '—' },
    ],
    activeOf: pill,
    details: [
      ['Employee Type', (r) => r.emp_type_name],
      ['Service Subtype From', (r) => fmtDate(r.serv_subtype_from)],
      ['Approx. End Date', (r) => fmtDate(r.appx_end_dt)],
      ['Crew Shift', (r) => r.crew_shift],
      ['Current Rank From', (r) => fmtDate(r.cur_rank_from)],
      ['Wage Process Date', (r) => fmtDate(r.wage_process_dt)],
      ['Date of Leaving', (r) => fmtDate(r.fs_emp_dol)],
    ],
  },
  // Rig Personnel > FS Relation Details: family members of an employee. No Active flag and no sister page.
  relation: {
    schemaKey: 'fs-relation-dtl',
    menuKey: 'hr.fs_relation_dtl',
    apiBase: '/api/hr/fs-relations/',
    paged: true,
    noStatus: true,
    byEmployee: true,
    title: 'FS Relation Details',
    newLabel: 'New Relation',
    listPath: '/rig-personnel/fs-relations',
    editPath: (id) => `/rig-personnel/fs-relations/${id}`,
    newPath: '/rig-personnel/fs-relations/new',
    idOf: (r) => r.fs_relation_id,
    nameOf: (r) => r.fs_relation_name,
    searchPlaceholder: 'Employee, name or relation…',
    other: null,
    columns: [
      { label: 'Employee', render: (r) => r.fs_emp_name, bold: true },
      { label: 'Name', render: (r) => r.fs_relation_name },
      { label: 'Relation', render: (r) => r.relation_name },
      { label: 'Gender', render: (r) => (r.gender === 'F' ? 'Female' : r.gender === 'M' ? 'Male' : '—') },
      { label: 'Date of Birth', render: (r) => fmtDate(r.fs_rel_dob) || '—' },
    ],
    activeOf: () => true,
    details: [
      ['Staff Code', (r) => r.fs_emp_staff_id],
      ['Rank', (r) => r.rank_name],
      ['Place of Birth', (r) => r.fs_rel_pob],
      ['Country', (r) => r.fs_rel_country_name],
      ['Passport No.', (r) => r.fs_rel_pp_no],
      ['Passport Date', (r) => fmtDate(r.fs_rel_pp_dt)],
      ['Passport Country', (r) => r.fs_rel_pp_country_name],
      ['Passport Location', (r) => r.fs_rel_pp_place_name],
      ['PP ECNR', (r) => yesNo(r.fs_rel_pp_ecnr)],
      ['Valid Until', (r) => fmtDate(r.fs_rel_pp_valid_till)],
    ],
  },
  // Rig Personnel > FS Certificates: certificates an employee holds, with the file. Active is the certificate's own flag.
  certificate: {
    schemaKey: 'fs-certificates',
    menuKey: 'hr.fs_certificates',
    apiBase: '/api/hr/fs-certificates/',
    paged: true,
    byEmployee: true,
    title: 'FS Certificates',
    newLabel: 'New Certificate',
    listPath: '/rig-personnel/fs-certificates',
    editPath: (id) => `/rig-personnel/fs-certificates/${id}`,
    newPath: '/rig-personnel/fs-certificates/new',
    idOf: (r) => r.fs_certificate_id,
    nameOf: (r) => `${r.fs_emp_name} · ${r.cert_name}`,
    searchPlaceholder: 'Employee, certificate or number…',
    other: null,
    fileOf: (r) => r.file_url,
    extraFilters: [
      {
        name: 'validity',
        label: 'Validity',
        options: [
          { value: '', label: 'All' },
          { value: 'valid', label: 'Still valid' },
          { value: 'soon', label: 'Expiring in 90 days' },
          { value: 'expired', label: 'Expired' },
        ],
      },
      {
        name: 'file',
        label: 'File',
        options: [
          { value: '', label: 'All' },
          { value: 'missing', label: 'Missing or out of date' },
        ],
      },
    ],
    columns: [
      { label: 'Employee', render: (r) => r.fs_emp_name, bold: true },
      { label: 'Certificate', render: (r) => r.cert_name },
      { label: 'Number', render: (r) => r.fs_cert_no || '—' },
      { label: 'Valid Until', render: (r) => fmtDate(r.fs_cert_valid_till) || '—' },
      { label: 'File', render: (r) => (r.file_state === 'current' ? 'Yes' : r.file_state === 'stale' ? 'Out of date' : 'No') },
    ],
    activeOf: (r) => r.fs_cert_active === 'Y',
    details: [
      ['Staff Code', (r) => r.fs_emp_staff_id],
      ['Rank', (r) => r.rank_name],
      ['Level', (r) => r.cert_level],
      ['Certificate Date', (r) => fmtDate(r.fs_cert_dt)],
      ['Location', (r) => r.location_name],
      ['Institute', (r) => r.institute_name],
    ],
  },
  // Rig Personnel > FS Previous Rig Experience: work done at other companies and rigs. No Active flag; rows keep a per-employee order.
  prvRigExp: {
    schemaKey: 'fs-prv-rig-exp',
    menuKey: 'hr.fs_prv_rig_exp',
    apiBase: '/api/hr/fs-prv-rig-exp/',
    paged: true,
    noStatus: true,
    byEmployee: true,
    title: 'FS Previous Rig Experience',
    newLabel: 'New Experience',
    listPath: '/rig-personnel/fs-prv-rig-exp',
    editPath: (id) => `/rig-personnel/fs-prv-rig-exp/${id}`,
    newPath: '/rig-personnel/fs-prv-rig-exp/new',
    idOf: (r) => r.prv_rig_ex_id,
    nameOf: (r) => `${r.fs_emp_name} · ${r.rig_company_name}`,
    searchPlaceholder: 'Employee, company or rig…',
    other: null,
    extraFilters: [
      {
        name: 'date_format',
        label: 'Date Format',
        options: [
          { value: '', label: 'All' },
          { value: 'D', label: 'Date' },
          { value: 'M', label: 'Month' },
          { value: 'Y', label: 'Year' },
        ],
      },
    ],
    columns: [
      { label: 'Employee', render: (r) => r.fs_emp_name, bold: true },
      { label: 'Staff Code', render: (r) => r.fs_emp_staff_id },
      { label: 'Company', render: (r) => r.rig_company_name },
      { label: 'Rank', render: (r) => r.rank_name },
      { label: 'Period', render: (r) => periodText(r) },
      { label: 'Experience', render: (r) => (r.exp_years == null && r.exp_months == null ? '—' : `${r.exp_years || 0} y ${r.exp_months || 0} m`) },
      { label: 'Order', render: (r) => r.display_order },
    ],
    activeOf: () => true,
    details: [
      ['Rig', (r) => r.rig_label],
      ['Rig Name', (r) => r.rig_name],
      ['Rig Subtype', (r) => r.rig_subtype_name],
      ['Rig Location', (r) => r.rig_location],
      ['Date Format', (r) => ({ D: 'Date', M: 'Month', Y: 'Year' })[r.date_format]],
    ],
  },
}
