const { DatabaseSync } = require('node:sqlite')
const crypto = require('node:crypto')
const sqlValue = value => typeof value === 'boolean' ? Number(value) : value && typeof value === 'object' ? JSON.stringify(value) : value

const ENTITY_TABLES = {
  tasks: ['title', 'status', 'priority', 'assignee', 'assignee_id', 'start_date', 'due_date', 'progress', 'notes', 'color',
    'wbs_code', 'predecessor_id', 'dependency_type', 'lag_days', 'is_milestone',
    'baseline_start', 'baseline_end', 'actual_start', 'actual_end', 'work_hours', 'parent_task_id',
    'recurrence_rule', 'recurrence_interval', 'recurrence_end_date', 'reminder_days', 'recurrence_source_id'],
  task_dependencies: ['task_id', 'predecessor_task_id', 'dependency_type', 'lag_days'],
  work_calendars: ['name', 'working_days', 'hours_per_day', 'holidays', 'is_default'],
  risks: ['title', 'category', 'probability', 'impact', 'owner', 'response', 'status', 'linked_task_id'],
  team: ['name', 'role', 'email', 'availability', 'weekly_capacity', 'hourly_cost', 'billing_rate', 'skills'],
  meetings: ['title', 'meeting_date', 'participants', 'agenda', 'decisions', 'actions', 'linked_task_id'],
  sprints: ['name', 'goal', 'start_date', 'end_date', 'status', 'capacity_points', 'review_notes', 'retrospective_notes'],
  backlog_items: ['title', 'item_type', 'description', 'acceptance_criteria', 'definition_done', 'priority',
    'story_points', 'status', 'sprint_id', 'assignee', 'assignee_id', 'linked_task_id', 'epic', 'parent_epic_id',
    'estimate_hours', 'start_date', 'due_date', 'rank'],
  attachments: ['entity_type', 'entity_id', 'file_name', 'mime_type', 'stored_path', 'size_bytes', 'caption'],
  suppliers: ['name', 'supplier_code', 'category', 'supplier_type', 'status', 'tax_id', 'registration_number',
    'contact_name', 'email', 'phone', 'address', 'country', 'website', 'qualification_score', 'risk_level',
    'payment_terms', 'notes'],
  procurements: ['reference', 'title', 'request_type', 'category', 'description', 'issue_date', 'deadline',
    'status', 'currency', 'estimated_budget', 'owner', 'linked_task_id', 'linked_risk_id', 'evaluation_method',
    'technical_weight', 'financial_weight'],
  supplier_quotes: ['procurement_id', 'supplier_id', 'quote_reference', 'submission_date', 'amount', 'currency',
    'lead_time_days', 'validity_date', 'technical_score', 'financial_score', 'compliance_score', 'total_score',
    'status', 'notes'],
  supplier_contracts: ['supplier_id', 'procurement_id', 'contract_number', 'title', 'start_date', 'end_date',
    'amount', 'currency', 'status', 'owner', 'payment_terms', 'deliverables', 'renewal_notice_days', 'linked_task_id'],
  supplier_evaluations: ['supplier_id', 'contract_id', 'evaluation_date', 'evaluator', 'quality_score',
    'delivery_score', 'cost_score', 'compliance_score', 'communication_score', 'overall_score', 'comments'],
  supplier_documents: ['supplier_id', 'procurement_id', 'contract_id', 'document_type', 'title', 'file_name',
    'stored_path', 'issue_date', 'expiry_date', 'status', 'notes'],
  comments: ['entity_type', 'entity_id', 'author_id', 'author_name', 'body', 'mentioned_user_ids'],
  activities: ['event_type', 'entity_type', 'entity_id', 'title', 'description', 'actor_name'],
  notifications: ['recipient_id', 'event_type', 'entity_type', 'entity_id', 'title', 'body', 'is_read'],
  checklist_items: ['entity_type', 'entity_id', 'title', 'is_done', 'rank'],
  sprint_snapshots: ['sprint_id', 'snapshot_date', 'total_points', 'remaining_points', 'completed_points', 'item_count', 'completed_count'],
  time_entries: ['member_id', 'member_name', 'task_id', 'entry_date', 'hours', 'billable', 'description', 'status'],
  cost_entries: ['description', 'category', 'cost_type', 'planned_amount', 'committed_amount', 'actual_amount',
    'entry_date', 'status', 'supplier_id', 'task_id', 'notes'],
  change_requests: ['title', 'description', 'reason', 'impact_scope', 'impact_schedule_days', 'impact_cost',
    'priority', 'requested_by', 'owner', 'status', 'decision', 'decision_date', 'linked_task_id', 'linked_risk_id'],
  issues: ['title', 'description', 'severity', 'owner', 'due_date', 'status', 'resolution', 'linked_task_id', 'linked_risk_id'],
  decisions: ['title', 'decision_date', 'context', 'decision', 'rationale', 'owner', 'status', 'linked_meeting_id',
    'linked_task_id', 'linked_change_id'],
  stakeholders: ['name', 'organization', 'role', 'category', 'influence', 'interest', 'current_engagement',
    'desired_engagement', 'sentiment', 'owner', 'communication_needs', 'email', 'phone', 'status'],
  raci_assignments: ['activity_label', 'task_id', 'responsible_member_id', 'accountable_member_id',
    'consulted_member_ids', 'informed_member_ids', 'notes'],
  conflicts: ['title', 'parties', 'category', 'severity', 'detected_date', 'owner', 'status',
    'resolution_strategy', 'resolution', 'linked_task_id'],
  communication_plans: ['audience', 'objective', 'content', 'channel', 'frequency', 'owner', 'next_date',
    'status', 'stakeholder_id'],
  action_items: ['title', 'description', 'source_type', 'source_label', 'owner', 'due_date', 'priority',
    'status', 'progress', 'linked_task_id', 'linked_risk_id'],
  custom_fields: ['entity_type', 'label', 'field_type', 'options', 'is_required', 'rank'],
  custom_field_values: ['field_id', 'entity_type', 'entity_id', 'value_text'],
}

class KavelyoDatabase {
  constructor(path) {
    this.db = new DatabaseSync(path)
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')
    this.migrate()
  }

  migrate() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, code TEXT, description TEXT,
        sponsor TEXT, manager TEXT, objective TEXT, success_criteria TEXT,
        start_date TEXT, end_date TEXT, budget REAL DEFAULT 0, currency TEXT DEFAULT 'XOF',
        status TEXT DEFAULT 'Planification', health TEXT DEFAULT 'good', methodology TEXT DEFAULT 'Hybride',
        product_goal TEXT, definition_done TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS workspaces (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE,
        mode TEXT DEFAULT 'local', account_type TEXT DEFAULT 'Personnel', subscription_plan TEXT DEFAULT 'Découverte',
        subscription_status TEXT DEFAULT 'Essai', seat_limit INTEGER DEFAULT 1, trial_ends_at TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY, value TEXT
      );
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY, full_name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
        phone TEXT, job_title TEXT, status TEXT DEFAULT 'Actif', timezone TEXT DEFAULT 'Africa/Abidjan',
        preferred_language TEXT DEFAULT 'fr',
        notify_email INTEGER DEFAULT 1, notify_whatsapp INTEGER DEFAULT 0,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS workspace_members (
        id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role TEXT NOT NULL DEFAULT 'Membre', status TEXT DEFAULT 'Actif',
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
        UNIQUE(workspace_id, user_id)
      );
      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        title TEXT NOT NULL, status TEXT DEFAULT 'À faire', priority TEXT DEFAULT 'Moyenne',
        assignee TEXT, start_date TEXT, due_date TEXT, progress INTEGER DEFAULT 0, notes TEXT, color TEXT,
        wbs_code TEXT, predecessor_id TEXT, dependency_type TEXT DEFAULT 'FS', lag_days INTEGER DEFAULT 0,
        is_milestone INTEGER DEFAULT 0, baseline_start TEXT, baseline_end TEXT,
        actual_start TEXT, actual_end TEXT, work_hours REAL DEFAULT 0, parent_task_id TEXT,
        recurrence_rule TEXT DEFAULT 'none', recurrence_interval INTEGER DEFAULT 1,
        recurrence_end_date TEXT, reminder_days INTEGER DEFAULT 0, recurrence_source_id TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS task_dependencies (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        predecessor_task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        dependency_type TEXT DEFAULT 'FS', lag_days INTEGER DEFAULT 0,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
        UNIQUE(task_id, predecessor_task_id)
      );
      CREATE TABLE IF NOT EXISTS work_calendars (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        name TEXT NOT NULL DEFAULT 'Calendrier du projet', working_days TEXT DEFAULT '1,2,3,4,5',
        hours_per_day REAL DEFAULT 8, holidays TEXT, is_default INTEGER DEFAULT 1,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS risks (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        title TEXT NOT NULL, category TEXT, probability INTEGER DEFAULT 1, impact INTEGER DEFAULT 1,
        owner TEXT, response TEXT, status TEXT DEFAULT 'Ouvert', linked_task_id TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS team (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        name TEXT NOT NULL, role TEXT, email TEXT, availability INTEGER DEFAULT 100, weekly_capacity REAL DEFAULT 40,
        hourly_cost REAL DEFAULT 0, billing_rate REAL DEFAULT 0, skills TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS meetings (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        title TEXT NOT NULL, meeting_date TEXT, participants TEXT, agenda TEXT, decisions TEXT, actions TEXT, linked_task_id TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS custom_fields (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        entity_type TEXT NOT NULL, label TEXT NOT NULL, field_type TEXT DEFAULT 'text', options TEXT,
        is_required INTEGER DEFAULT 0, rank INTEGER DEFAULT 0,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS custom_field_values (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        field_id TEXT NOT NULL REFERENCES custom_fields(id) ON DELETE CASCADE,
        entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, value_text TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
        UNIQUE(field_id,entity_type,entity_id)
      );
      CREATE TABLE IF NOT EXISTS sprints (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        name TEXT NOT NULL, goal TEXT, start_date TEXT, end_date TEXT, status TEXT DEFAULT 'Planifié',
        capacity_points INTEGER DEFAULT 0, review_notes TEXT, retrospective_notes TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS backlog_items (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        title TEXT NOT NULL, item_type TEXT DEFAULT 'User Story', description TEXT, acceptance_criteria TEXT,
        definition_done TEXT, priority TEXT DEFAULT 'Moyenne', story_points INTEGER DEFAULT 0,
        status TEXT DEFAULT 'Backlog', sprint_id TEXT, assignee TEXT, linked_task_id TEXT,
        epic TEXT, rank INTEGER DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS suppliers (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        name TEXT NOT NULL, supplier_code TEXT, category TEXT, supplier_type TEXT DEFAULT 'Services',
        status TEXT DEFAULT 'Prospect', tax_id TEXT, registration_number TEXT, contact_name TEXT,
        email TEXT, phone TEXT, address TEXT, country TEXT, website TEXT, qualification_score REAL DEFAULT 0,
        risk_level TEXT DEFAULT 'Moyen', payment_terms TEXT, notes TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS procurements (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        reference TEXT, title TEXT NOT NULL, request_type TEXT DEFAULT 'RFQ', category TEXT, description TEXT,
        issue_date TEXT, deadline TEXT, status TEXT DEFAULT 'Brouillon', currency TEXT DEFAULT 'XOF',
        estimated_budget REAL DEFAULT 0, owner TEXT, linked_task_id TEXT, linked_risk_id TEXT,
        evaluation_method TEXT, technical_weight REAL DEFAULT 60, financial_weight REAL DEFAULT 40,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS supplier_quotes (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        procurement_id TEXT, supplier_id TEXT, quote_reference TEXT, submission_date TEXT,
        amount REAL DEFAULT 0, currency TEXT DEFAULT 'XOF', lead_time_days INTEGER DEFAULT 0,
        validity_date TEXT, technical_score REAL DEFAULT 0, financial_score REAL DEFAULT 0,
        compliance_score REAL DEFAULT 0, total_score REAL DEFAULT 0, status TEXT DEFAULT 'Reçue', notes TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS supplier_contracts (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        supplier_id TEXT, procurement_id TEXT, contract_number TEXT, title TEXT NOT NULL,
        start_date TEXT, end_date TEXT, amount REAL DEFAULT 0, currency TEXT DEFAULT 'XOF',
        status TEXT DEFAULT 'Brouillon', owner TEXT, payment_terms TEXT, deliverables TEXT,
        renewal_notice_days INTEGER DEFAULT 30, linked_task_id TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS supplier_evaluations (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        supplier_id TEXT, contract_id TEXT, evaluation_date TEXT, evaluator TEXT,
        quality_score REAL DEFAULT 0, delivery_score REAL DEFAULT 0, cost_score REAL DEFAULT 0,
        compliance_score REAL DEFAULT 0, communication_score REAL DEFAULT 0, overall_score REAL DEFAULT 0,
        comments TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS supplier_documents (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        supplier_id TEXT, procurement_id TEXT, contract_id TEXT, document_type TEXT,
        title TEXT NOT NULL, file_name TEXT, stored_path TEXT, issue_date TEXT, expiry_date TEXT,
        status TEXT DEFAULT 'Valide', notes TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS attachments (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, file_name TEXT NOT NULL,
        mime_type TEXT NOT NULL, stored_path TEXT NOT NULL, size_bytes INTEGER DEFAULT 0, caption TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS comments (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        entity_type TEXT NOT NULL DEFAULT 'project', entity_id TEXT NOT NULL,
        author_id TEXT, author_name TEXT NOT NULL DEFAULT 'Chef de projet', body TEXT NOT NULL, mentioned_user_ids TEXT DEFAULT '[]',
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS activities (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        recipient_id TEXT, event_type TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT,
        title TEXT NOT NULL, description TEXT, actor_name TEXT NOT NULL DEFAULT 'Chef de projet',
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        event_type TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT,
        title TEXT NOT NULL, body TEXT, is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS checklist_items (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, title TEXT NOT NULL,
        is_done INTEGER NOT NULL DEFAULT 0, rank INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sprint_snapshots (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        sprint_id TEXT NOT NULL, snapshot_date TEXT NOT NULL, total_points REAL NOT NULL DEFAULT 0,
        remaining_points REAL NOT NULL DEFAULT 0, completed_points REAL NOT NULL DEFAULT 0,
        item_count INTEGER NOT NULL DEFAULT 0, completed_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS time_entries (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        member_id TEXT, member_name TEXT NOT NULL, task_id TEXT, entry_date TEXT NOT NULL,
        hours REAL NOT NULL DEFAULT 0, billable INTEGER NOT NULL DEFAULT 0,
        description TEXT, status TEXT NOT NULL DEFAULT 'Brouillon',
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS cost_entries (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        description TEXT NOT NULL, category TEXT, cost_type TEXT DEFAULT 'Ponctuel',
        planned_amount REAL NOT NULL DEFAULT 0, committed_amount REAL NOT NULL DEFAULT 0,
        actual_amount REAL NOT NULL DEFAULT 0, entry_date TEXT, status TEXT DEFAULT 'Prévu',
        supplier_id TEXT, task_id TEXT, notes TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS change_requests (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        title TEXT NOT NULL, description TEXT, reason TEXT, impact_scope TEXT,
        impact_schedule_days REAL DEFAULT 0, impact_cost REAL DEFAULT 0, priority TEXT DEFAULT 'Moyenne',
        requested_by TEXT, owner TEXT, status TEXT DEFAULT 'Soumise', decision TEXT, decision_date TEXT,
        linked_task_id TEXT, linked_risk_id TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS issues (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        title TEXT NOT NULL, description TEXT, severity TEXT DEFAULT 'Moyenne', owner TEXT, due_date TEXT,
        status TEXT DEFAULT 'Ouvert', resolution TEXT, linked_task_id TEXT, linked_risk_id TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS decisions (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        title TEXT NOT NULL, decision_date TEXT, context TEXT, decision TEXT, rationale TEXT, owner TEXT,
        status TEXT DEFAULT 'Décidée', linked_meeting_id TEXT, linked_task_id TEXT, linked_change_id TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS stakeholders (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        name TEXT NOT NULL, organization TEXT, role TEXT, category TEXT DEFAULT 'Externe',
        influence INTEGER DEFAULT 3, interest INTEGER DEFAULT 3,
        current_engagement TEXT DEFAULT 'Neutre', desired_engagement TEXT DEFAULT 'Soutien',
        sentiment TEXT DEFAULT 'Neutre', owner TEXT, communication_needs TEXT, email TEXT, phone TEXT,
        status TEXT DEFAULT 'Actif', created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS raci_assignments (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        activity_label TEXT NOT NULL, task_id TEXT, responsible_member_id TEXT, accountable_member_id TEXT,
        consulted_member_ids TEXT, informed_member_ids TEXT, notes TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS conflicts (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        title TEXT NOT NULL, parties TEXT, category TEXT, severity TEXT DEFAULT 'Moyenne', detected_date TEXT,
        owner TEXT, status TEXT DEFAULT 'Ouvert', resolution_strategy TEXT, resolution TEXT, linked_task_id TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS communication_plans (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        audience TEXT NOT NULL, objective TEXT, content TEXT, channel TEXT DEFAULT 'Réunion', frequency TEXT,
        owner TEXT, next_date TEXT, status TEXT DEFAULT 'Actif', stakeholder_id TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS action_items (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        title TEXT NOT NULL, description TEXT, source_type TEXT DEFAULT 'Manuel', source_label TEXT,
        owner TEXT, due_date TEXT, priority TEXT DEFAULT 'Moyenne', status TEXT DEFAULT 'À faire',
        progress INTEGER DEFAULT 0, linked_task_id TEXT, linked_risk_id TEXT, linked_meeting_id TEXT, linked_decision_id TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS project_templates (
        id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        name TEXT NOT NULL, description TEXT, methodology TEXT DEFAULT 'Hybride', snapshot TEXT NOT NULL DEFAULT '{}',
        created_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
    `)
    const taskColumns = this.db.prepare('PRAGMA table_info(tasks)').all().map(column => column.name)
    const taskMigrations = {
      color: 'TEXT', wbs_code: 'TEXT', predecessor_id: 'TEXT', dependency_type: "TEXT DEFAULT 'FS'",
      lag_days: 'INTEGER DEFAULT 0', is_milestone: 'INTEGER DEFAULT 0', baseline_start: 'TEXT',
      baseline_end: 'TEXT', actual_start: 'TEXT', actual_end: 'TEXT', work_hours: 'REAL DEFAULT 0',
      parent_task_id: 'TEXT', recurrence_rule: "TEXT DEFAULT 'none'", recurrence_interval: 'INTEGER DEFAULT 1',
      recurrence_end_date: 'TEXT', reminder_days: 'INTEGER DEFAULT 0', recurrence_source_id: 'TEXT'
    }
    Object.entries(taskMigrations).forEach(([column, definition]) => {
      if (!taskColumns.includes(column)) this.db.exec(`ALTER TABLE tasks ADD COLUMN ${column} ${definition}`)
    })
    const ensureColumn = (table, column, definition) => {
      const columns = this.db.prepare(`PRAGMA table_info(${table})`).all().map(item => item.name)
      if (!columns.includes(column)) this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
    }
    ensureColumn('risks', 'linked_task_id', 'TEXT')
    ensureColumn('meetings', 'linked_task_id', 'TEXT')
    ensureColumn('action_items', 'linked_meeting_id', 'TEXT')
    ensureColumn('action_items', 'linked_decision_id', 'TEXT')
    ensureColumn('team', 'weekly_capacity', 'REAL DEFAULT 40')
    ensureColumn('team', 'hourly_cost', 'REAL DEFAULT 0')
    ensureColumn('team', 'billing_rate', 'REAL DEFAULT 0')
    ensureColumn('projects', 'methodology', "TEXT DEFAULT 'Hybride'")
    ensureColumn('projects', 'product_goal', 'TEXT')
    ensureColumn('projects', 'definition_done', 'TEXT')
    ensureColumn('projects', 'workspace_id', 'TEXT')
    ensureColumn('projects', 'theme_color', "TEXT DEFAULT '#4f46e5'")
    ensureColumn('projects', 'logo_path', 'TEXT')
    ensureColumn('projects', 'currency', "TEXT DEFAULT 'XOF'")
    ensureColumn('tasks', 'assignee_id', 'TEXT')
    ensureColumn('backlog_items', 'assignee_id', 'TEXT')
    ensureColumn('backlog_items', 'parent_epic_id', 'TEXT')
    ensureColumn('backlog_items', 'estimate_hours', 'REAL DEFAULT 0')
    ensureColumn('backlog_items', 'start_date', 'TEXT')
    ensureColumn('backlog_items', 'due_date', 'TEXT')
    ensureColumn('workspaces', 'account_type', "TEXT DEFAULT 'Personnel'")
    ensureColumn('workspaces', 'subscription_plan', "TEXT DEFAULT 'Découverte'")
    ensureColumn('workspaces', 'subscription_status', "TEXT DEFAULT 'Essai'")
    ensureColumn('workspaces', 'seat_limit', 'INTEGER DEFAULT 1')
    ensureColumn('workspaces', 'trial_ends_at', 'TEXT')
    ensureColumn('users', 'notify_in_app', 'INTEGER DEFAULT 1')
    ensureColumn('users', 'notify_assignments', 'INTEGER DEFAULT 1')
    ensureColumn('users', 'notify_status_changes', 'INTEGER DEFAULT 1')
    ensureColumn('users', 'notify_comments', 'INTEGER DEFAULT 1')
    ensureColumn('users', 'daily_digest', 'INTEGER DEFAULT 1')
    ensureColumn('users', 'quiet_start', "TEXT DEFAULT '20:00'")
    ensureColumn('users', 'quiet_end', "TEXT DEFAULT '07:00'")
    ensureColumn('users', 'preferred_language', "TEXT DEFAULT 'fr'")
    ensureColumn('comments', 'author_id', 'TEXT')
    ensureColumn('comments', 'mentioned_user_ids', "TEXT DEFAULT '[]'")
    ensureColumn('notifications', 'recipient_id', 'TEXT')
    ensureColumn('custom_fields', 'is_required', 'INTEGER DEFAULT 0')
    ensureColumn('custom_fields', 'rank', 'INTEGER DEFAULT 0')
    ensureColumn('custom_fields', 'updated_at', 'TEXT')
    this.db.exec("UPDATE custom_fields SET updated_at=created_at WHERE updated_at IS NULL")
    for (const table of ['procurements','supplier_quotes','supplier_contracts']) {
      this.db.exec(`UPDATE ${table} SET currency=COALESCE((SELECT currency FROM projects WHERE projects.id=${table}.project_id),'XOF')`)
    }
    this.ensureLocalWorkspace()
    const palette = ['#4f46e5','#0f9f8f','#e46c45','#2878c7','#9b51c7','#cf4f83','#ca8a04','#475569']
    const colorless = this.db.prepare("SELECT id FROM tasks WHERE color IS NULL OR color = ''").all()
    const paint = this.db.prepare('UPDATE tasks SET color=? WHERE id=?')
    colorless.forEach((task, index) => paint.run(palette[index % palette.length], task.id))
    const uncoded = this.db.prepare("SELECT id FROM tasks WHERE wbs_code IS NULL OR wbs_code = '' ORDER BY created_at").all()
    const codeTask = this.db.prepare('UPDATE tasks SET wbs_code=? WHERE id=?')
    uncoded.forEach((task, index) => codeTask.run(String(index + 1), task.id))
  }

  ensureLocalWorkspace() {
    const selectedId = this.db.prepare("SELECT value FROM app_settings WHERE key='active_workspace_id'").get()?.value
    const existing = (selectedId&&this.db.prepare('SELECT * FROM workspaces WHERE id=?').get(selectedId)) || this.db.prepare('SELECT * FROM workspaces ORDER BY created_at LIMIT 1').get()
    if (existing) {
      this.db.prepare("INSERT INTO app_settings(key,value) VALUES('active_workspace_id',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(existing.id)
      this.db.prepare("UPDATE projects SET workspace_id=? WHERE workspace_id IS NULL OR workspace_id='' ").run(existing.id)
      return existing
    }
    const now = new Date().toISOString()
    const workspaceId = crypto.randomUUID(); const userId = crypto.randomUUID(); const membershipId = crypto.randomUUID()
    const trialEnd = new Date(Date.now() + 14 * 86400000).toISOString()
    this.db.prepare(`INSERT INTO workspaces (id,name,slug,mode,account_type,subscription_plan,subscription_status,seat_limit,trial_ends_at,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(workspaceId, 'Mon espace Kavelyo', `espace-${workspaceId.slice(0, 8)}`, 'local', 'Personnel', 'Découverte', 'Essai', 1, trialEnd, now, now)
    this.db.prepare(`INSERT INTO users (id,full_name,email,job_title,status,timezone,notify_email,notify_whatsapp,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).run(userId, 'Chef de projet', `admin-${userId.slice(0, 8)}@kavelyo.local`, 'Administrateur', 'Actif', 'Africa/Abidjan', 1, 0, now, now)
    this.db.prepare(`INSERT INTO workspace_members (id,workspace_id,user_id,role,status,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?)`).run(membershipId, workspaceId, userId, 'Propriétaire', 'Actif', now, now)
    this.db.prepare("INSERT INTO app_settings(key,value) VALUES('active_workspace_id',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(workspaceId)
    this.db.prepare("UPDATE projects SET workspace_id=? WHERE workspace_id IS NULL OR workspace_id='' ").run(workspaceId)
    return this.db.prepare('SELECT * FROM workspaces WHERE id=?').get(workspaceId)
  }

  getWorkspace() {
    const workspace = this.ensureLocalWorkspace()
    const members = this.db.prepare(`SELECT wm.id membership_id, wm.role, wm.status membership_status,
      u.id, u.full_name, u.email, u.phone, u.job_title, u.status, u.timezone, u.preferred_language, u.notify_email, u.notify_whatsapp,
      u.notify_in_app, u.notify_assignments, u.notify_status_changes, u.notify_comments, u.daily_digest, u.quiet_start, u.quiet_end
      FROM workspace_members wm JOIN users u ON u.id=wm.user_id
      WHERE wm.workspace_id=? ORDER BY CASE wm.role WHEN 'Propriétaire' THEN 0 WHEN 'Administrateur' THEN 1 WHEN 'Chef de projet' THEN 2 ELSE 3 END, u.full_name`).all(workspace.id)
    return { workspace, members, current_user: members[0] || null }
  }

  listWorkspaces() {
    const state=this.getWorkspace(),userId=state.current_user?.id
    if(!userId)return []
    return this.db.prepare(`SELECT w.*,wm.role,(SELECT COUNT(*) FROM projects p WHERE p.workspace_id=w.id) project_count
      FROM workspaces w JOIN workspace_members wm ON wm.workspace_id=w.id
      WHERE wm.user_id=? AND wm.status='Actif' ORDER BY w.created_at`).all(userId)
  }

  selectWorkspace(id) {
    const current=this.getWorkspace().current_user
    const membership=current&&this.db.prepare("SELECT id FROM workspace_members WHERE workspace_id=? AND user_id=? AND status='Actif'").get(id,current.id)
    if(!membership)throw new Error("Vous n’avez pas accès à cet espace de travail")
    this.db.prepare("INSERT INTO app_settings(key,value) VALUES('active_workspace_id',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(id)
    return this.getWorkspace()
  }

  createWorkspace(data) {
    const current=this.getWorkspace().current_user
    if(!current)throw new Error('Utilisateur local introuvable')
    const name=String(data.name||'').trim(),accountType=data.account_type==='Personnel'?'Personnel':'Organisation'
    if(name.length<2||name.length>80)throw new Error('Le nom doit contenir entre 2 et 80 caractères')
    const owned=this.db.prepare("SELECT w.account_type FROM workspaces w JOIN workspace_members wm ON wm.workspace_id=w.id WHERE wm.user_id=? AND wm.role='Propriétaire'").all(current.id)
    if(owned.length>=5)throw new Error('La limite de 5 espaces possédés est atteinte')
    if(accountType==='Personnel'&&owned.some(space=>space.account_type==='Personnel'))throw new Error('Ce compte possède déjà un espace personnel')
    const id=crypto.randomUUID(),now=new Date().toISOString(),seats=accountType==='Organisation'?3:1
    this.db.prepare(`INSERT INTO workspaces(id,name,slug,mode,account_type,subscription_plan,subscription_status,seat_limit,trial_ends_at,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)`).run(id,name,`${name.toLowerCase().replace(/[^a-z0-9]+/g,'-')}-${id.slice(0,8)}`,'local',accountType,'Découverte','Local',seats,null,now,now)
    this.db.prepare(`INSERT INTO workspace_members(id,workspace_id,user_id,role,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?)`).run(crypto.randomUUID(),id,current.id,'Propriétaire','Actif',now,now)
    this.db.prepare("INSERT INTO app_settings(key,value) VALUES('active_workspace_id',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(id)
    return this.getWorkspace()
  }

  updateWorkspace(data) {
    const workspace = this.ensureLocalWorkspace(); const name = String(data.name || '').trim()
    if (!name) throw new Error("Le nom de l’espace est obligatoire")
    const accountType = ['Personnel', 'Organisation'].includes(data.account_type) ? data.account_type : workspace.account_type
    const seatLimit = accountType === 'Organisation' ? Math.max(Number(workspace.seat_limit) || 5, 5) : 1
    this.db.prepare('UPDATE workspaces SET name=?, account_type=?, seat_limit=?, updated_at=? WHERE id=?').run(name, accountType, seatLimit, new Date().toISOString(), workspace.id)
    return this.getWorkspace()
  }

  createWorkspaceMember(data) {
    const workspace = this.ensureLocalWorkspace(); const now = new Date().toISOString()
    const fullName = String(data.full_name || '').trim(); const email = String(data.email || '').trim().toLowerCase()
    if (!fullName || !email) throw new Error('Le nom et l’adresse e-mail sont obligatoires')
    let user = this.db.prepare('SELECT * FROM users WHERE email=?').get(email)
    if (!user) {
      const id = crypto.randomUUID()
      this.db.prepare(`INSERT INTO users (id,full_name,email,phone,job_title,status,timezone,notify_email,notify_whatsapp,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(id, fullName, email, data.phone || '', data.job_title || '', 'Invité', data.timezone || 'Africa/Abidjan', data.notify_email ? 1 : 0, data.notify_whatsapp ? 1 : 0, now, now)
      user = this.db.prepare('SELECT * FROM users WHERE id=?').get(id)
    }
    const alreadyMember = this.db.prepare('SELECT id FROM workspace_members WHERE workspace_id=? AND user_id=?').get(workspace.id, user.id)
    if (alreadyMember) throw new Error('Cette personne appartient déjà à cet espace')
    this.db.prepare(`INSERT INTO workspace_members (id,workspace_id,user_id,role,status,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?)`).run(crypto.randomUUID(), workspace.id, user.id, data.role || 'Membre', 'Invitation en attente', now, now)
    return this.getWorkspace()
  }

  removeWorkspaceMember(membershipId) {
    const membership = this.db.prepare('SELECT * FROM workspace_members WHERE id=?').get(membershipId)
    if (!membership) return this.getWorkspace()
    if (membership.role === 'Propriétaire') throw new Error("Le propriétaire de l’espace ne peut pas être retiré")
    this.db.prepare('DELETE FROM workspace_members WHERE id=?').run(membershipId)
    return this.getWorkspace()
  }

  updateWorkspaceMemberRole(membershipId, role) {
    const allowed=['Administrateur','Chef de projet','Scrum Master','Product Owner','Membre','Observateur','Fournisseur externe']
    if(!allowed.includes(role))throw new Error('Rôle non autorisé')
    const membership=this.db.prepare('SELECT * FROM workspace_members WHERE id=?').get(membershipId)
    if(!membership)return this.getWorkspace()
    if(membership.role==='Propriétaire')throw new Error('Le rôle du propriétaire ne peut pas être modifié')
    this.db.prepare('UPDATE workspace_members SET role=?,updated_at=? WHERE id=?').run(role,new Date().toISOString(),membershipId)
    return this.getWorkspace()
  }

  updateCurrentUserPreferences(data) {
    const state = this.getWorkspace(); const user = state.current_user
    if (!user) throw new Error('Utilisateur local introuvable')
    const allowed = ['phone','notify_email','notify_whatsapp','notify_in_app','notify_assignments','notify_status_changes','notify_comments','daily_digest','quiet_start','quiet_end']
    const entries = Object.entries(data).filter(([key]) => allowed.includes(key))
    if (entries.length) this.db.prepare(`UPDATE users SET ${entries.map(([key])=>`${key}=?`).join(',')},updated_at=? WHERE id=?`).run(...entries.map(([,value])=>sqlValue(value)),new Date().toISOString(),user.id)
    return this.getWorkspace()
  }

  updateCurrentUserProfile(data) {
    const state=this.getWorkspace(),user=state.current_user
    if(!user)throw new Error('Utilisateur local introuvable')
    const fullName=String(data.full_name||'').trim()
    if(fullName.length<2||fullName.length>80)throw new Error('Le nom doit contenir entre 2 et 80 caractères')
    const preferredLanguage=data.preferred_language==='en'?'en':'fr'
    this.db.prepare('UPDATE users SET full_name=?,phone=?,job_title=?,timezone=?,preferred_language=?,updated_at=? WHERE id=?').run(fullName,String(data.phone||'').trim(),String(data.job_title||'').trim(),data.timezone||'Africa/Abidjan',preferredLanguage,new Date().toISOString(),user.id)
    return this.getWorkspace()
  }

  listProjects() {
    const workspace=this.ensureLocalWorkspace()
    return this.db.prepare(`SELECT p.*,
      (SELECT COUNT(*) FROM tasks t WHERE t.project_id=p.id) task_count,
      (SELECT COALESCE(ROUND(AVG(progress)),0) FROM tasks t WHERE t.project_id=p.id) progress,
      (SELECT COUNT(*) FROM risks r WHERE r.project_id=p.id AND r.status!='Fermé') open_risks
      FROM projects p WHERE p.workspace_id=? ORDER BY updated_at DESC`).all(workspace.id)
  }

  createProject(data) {
    const id = crypto.randomUUID(); const now = new Date().toISOString()
    const workspace = this.ensureLocalWorkspace()
    this.db.prepare(`INSERT INTO projects (id,name,code,description,manager,start_date,end_date,budget,currency,status,health,methodology,theme_color,workspace_id,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, data.name, data.code || '', data.description || '', data.manager || '', data.start_date || '', data.end_date || '', Number(data.budget)||0, data.currency || 'XOF', 'Initialisation', 'good', data.methodology || 'Hybride', data.theme_color || '#4f46e5', workspace.id, now, now)
    return this.db.prepare('SELECT * FROM projects WHERE id=?').get(id)
  }

  updateProject(id, data) {
    const allowed = ['name','code','description','sponsor','manager','objective','success_criteria','start_date','end_date','budget','currency','status','health','methodology','product_goal','definition_done','theme_color','logo_path']
    const entries = Object.entries(data).filter(([key]) => allowed.includes(key))
    if (!entries.length) return this.db.prepare('SELECT * FROM projects WHERE id=?').get(id)
    const sql = `UPDATE projects SET ${entries.map(([key]) => `${key}=?`).join(',')}, updated_at=? WHERE id=?`
    this.db.prepare(sql).run(...entries.map(([,v]) => sqlValue(v)), new Date().toISOString(), id)
    if ('currency' in data) {
      const currency = data.currency || 'XOF'
      for (const table of ['procurements','supplier_quotes','supplier_contracts']) this.db.prepare(`UPDATE ${table} SET currency=?,updated_at=? WHERE project_id=?`).run(currency,new Date().toISOString(),id)
    }
    return this.db.prepare('SELECT * FROM projects WHERE id=?').get(id)
  }

  listProjectTemplates() {
    const workspace=this.ensureLocalWorkspace()
    return this.db.prepare('SELECT * FROM project_templates WHERE workspace_id=? ORDER BY created_at DESC').all(workspace.id).map(row=>({...row,snapshot:JSON.parse(row.snapshot||'{}')}))
  }

  createProjectTemplate(data) {
    const workspace=this.ensureLocalWorkspace(),current=this.getWorkspace().current_user,id=crypto.randomUUID(),now=new Date().toISOString()
    this.db.prepare('INSERT INTO project_templates(id,workspace_id,name,description,methodology,snapshot,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(id,workspace.id,String(data.name||'').trim(),String(data.description||''),data.methodology||'Hybride',JSON.stringify(data.snapshot||{}),current?.id||null,now,now)
    return this.listProjectTemplates().find(row=>row.id===id)
  }

  deleteProjectTemplate(id) {
    const workspace=this.ensureLocalWorkspace()
    this.db.prepare('DELETE FROM project_templates WHERE id=? AND workspace_id=?').run(id,workspace.id)
    return {ok:true}
  }

  listEntities(type, projectId) {
    if (!ENTITY_TABLES[type]) throw new Error('Type non autorisé')
    const orders = { meetings: 'meeting_date DESC', procurements: 'deadline ASC', supplier_contracts: 'end_date ASC', supplier_documents: 'expiry_date ASC', checklist_items: 'rank ASC, created_at ASC', sprint_snapshots: 'snapshot_date ASC, created_at ASC', time_entries: 'entry_date DESC, created_at DESC', cost_entries: 'entry_date DESC, created_at DESC', decisions: 'decision_date DESC, created_at DESC', issues: 'due_date ASC, created_at DESC', communication_plans: 'next_date ASC, created_at DESC', conflicts: 'detected_date DESC, created_at DESC', stakeholders: 'influence DESC, interest DESC, created_at DESC' }
    const order = orders[type] || 'created_at DESC'
    return this.db.prepare(`SELECT * FROM ${type} WHERE project_id=? ORDER BY ${order}`).all(projectId)
  }

  createEntity(type, data) {
    const columns = ENTITY_TABLES[type]
    if (!columns) throw new Error('Type non autorisé')
    const id = crypto.randomUUID(); const now = new Date().toISOString()
    if (['procurements','supplier_quotes','supplier_contracts'].includes(type)) data.currency = this.db.prepare('SELECT currency FROM projects WHERE id=?').get(data.project_id)?.currency || 'XOF'
    if (type === 'tasks' && !data.color) {
      const palette = ['#4f46e5','#0f9f8f','#e46c45','#2878c7','#9b51c7','#cf4f83','#ca8a04','#475569']
      data.color = palette[crypto.randomInt(palette.length)]
    }
    if (type === 'tasks' && !data.wbs_code) {
      const total = this.db.prepare('SELECT COUNT(*) AS total FROM tasks WHERE project_id=?').get(data.project_id).total
      data.wbs_code = String(total + 1)
    }
    if(type==='tasks'&&data.parent_task_id)this.validateTaskParent(id,data.project_id,data.parent_task_id)
    const fields = ['id','project_id',...columns,'created_at','updated_at']
    const values = [id,data.project_id,...columns.map((key) => sqlValue(data[key] ?? null)),now,now]
    this.db.prepare(`INSERT INTO ${type} (${fields.join(',')}) VALUES (${fields.map(()=>'?').join(',')})`).run(...values)
    if(type==='tasks')this.refreshTaskParent(data.parent_task_id)
    return this.db.prepare(`SELECT * FROM ${type} WHERE id=?`).get(id)
  }

  updateEntity(type, id, data) {
    const allowed = ENTITY_TABLES[type]
    if (!allowed) throw new Error('Type non autorisé')
    if (['procurements','supplier_quotes','supplier_contracts'].includes(type)) {
      const row=this.db.prepare(`SELECT project_id FROM ${type} WHERE id=?`).get(id)
      data={...data,currency:this.db.prepare('SELECT currency FROM projects WHERE id=?').get(row?.project_id)?.currency||'XOF'}
    }
    const previous=type==='tasks'?this.db.prepare('SELECT * FROM tasks WHERE id=?').get(id):null
    if(type==='tasks'&&data.parent_task_id)this.validateTaskParent(id,previous?.project_id,data.parent_task_id)
    const entries = Object.entries(data).filter(([key]) => allowed.includes(key))
    if (entries.length) this.db.prepare(`UPDATE ${type} SET ${entries.map(([key])=>`${key}=?`).join(',')},updated_at=? WHERE id=?`).run(...entries.map(([,v])=>sqlValue(v)),new Date().toISOString(),id)
    if(type==='tasks'){
      const current=this.db.prepare('SELECT * FROM tasks WHERE id=?').get(id)
      this.refreshTaskParent(previous?.parent_task_id)
      if(current?.parent_task_id!==previous?.parent_task_id)this.refreshTaskParent(current?.parent_task_id)
      if(previous?.status!=='Terminé'&&current?.status==='Terminé')this.createNextRecurringTask(current)
    }
    return this.db.prepare(`SELECT * FROM ${type} WHERE id=?`).get(id)
  }

  deleteEntity(type, id) {
    if (!ENTITY_TABLES[type]) throw new Error('Type non autorisé')
    const previous=type==='tasks'?this.db.prepare('SELECT parent_task_id FROM tasks WHERE id=?').get(id):null
    if (type === 'tasks') this.db.prepare('DELETE FROM task_dependencies WHERE task_id=? OR predecessor_task_id=?').run(id,id)
    this.db.prepare(`DELETE FROM ${type} WHERE id=?`).run(id)
    if(type==='tasks')this.refreshTaskParent(previous?.parent_task_id)
    return { ok: true }
  }

  validateTaskParent(id,projectId,parentId){
    const parent=this.db.prepare('SELECT id,project_id,parent_task_id FROM tasks WHERE id=?').get(parentId)
    if(!parent||parent.project_id!==projectId)throw new Error('La sous-tâche et son activité parente doivent appartenir au même projet')
    let cursor=parent
    while(cursor){if(cursor.id===id)throw new Error('Cette hiérarchie créerait une boucle');cursor=cursor.parent_task_id?this.db.prepare('SELECT id,project_id,parent_task_id FROM tasks WHERE id=?').get(cursor.parent_task_id):null}
  }

  refreshTaskParent(parentId){
    if(!parentId)return
    const children=this.db.prepare('SELECT status,progress FROM tasks WHERE parent_task_id=?').all(parentId)
    if(!children.length)return
    const progress=Math.round(children.reduce((sum,row)=>sum+Number(row.progress||0),0)/children.length)
    const status=children.every(row=>row.status==='Terminé')?'Terminé':children.some(row=>row.status==='Bloqué')?'Bloqué':children.some(row=>['En cours','Terminé'].includes(row.status))?'En cours':'À faire'
    const parent=this.db.prepare('SELECT parent_task_id FROM tasks WHERE id=?').get(parentId)
    this.db.prepare('UPDATE tasks SET progress=?,status=?,updated_at=? WHERE id=?').run(progress,status,new Date().toISOString(),parentId)
    this.refreshTaskParent(parent?.parent_task_id)
  }

  createNextRecurringTask(task){
    if(!task||!['daily','weekly','monthly'].includes(task.recurrence_rule))return
    const base=new Date(`${task.due_date||task.start_date||new Date().toISOString().slice(0,10)}T12:00:00`),interval=Math.max(1,Number(task.recurrence_interval)||1)
    if(task.recurrence_rule==='daily')base.setDate(base.getDate()+interval)
    if(task.recurrence_rule==='weekly')base.setDate(base.getDate()+7*interval)
    if(task.recurrence_rule==='monthly')base.setMonth(base.getMonth()+interval)
    const due=base.toISOString().slice(0,10)
    if(task.recurrence_end_date&&due>task.recurrence_end_date)return
    const source=task.recurrence_source_id||task.id
    if(this.db.prepare('SELECT id FROM tasks WHERE recurrence_source_id=? AND due_date=?').get(source,due))return
    const duration=task.start_date&&task.due_date?Math.max(0,Math.round((new Date(`${task.due_date}T12:00:00`)-new Date(`${task.start_date}T12:00:00`))/86400000)):0
    const startDate=task.start_date?new Date(base.getTime()-duration*86400000).toISOString().slice(0,10):null
    this.createEntity('tasks',{...Object.fromEntries(ENTITY_TABLES.tasks.map(key=>[key,task[key]])),project_id:task.project_id,status:'À faire',progress:0,start_date:startDate,due_date:due,recurrence_source_id:source})
  }

  getEntity(type, id) {
    if (!ENTITY_TABLES[type]) throw new Error('Type non autorisé')
    return this.db.prepare(`SELECT * FROM ${type} WHERE id=?`).get(id)
  }
}

module.exports = { KavelyoDatabase }
