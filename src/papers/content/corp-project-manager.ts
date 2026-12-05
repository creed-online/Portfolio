import type { PaperContent } from '../types.ts'

/*
 * Sources:
 *   [R] owner's resume (CORP Project Manager, 2026)
 *   [GH] README of github.com/creed-online/CORP-Project-Manager (fetched 2026-12-05)
 * Left out: users, deployments or a live URL (none exist); automated tests (the README lists
 * them as future work).
 */
export const corpProjectManager: PaperContent = {
  id: 'corp-project-manager',
  tagline: 'a role-based REST API',
  kicker: 'Case study · backend API',
  // [GH] "A secure, role-based REST API for collaborative project and task management."
  claim: 'A REST API for team projects, where every route checks who you are and what your role lets you do.',
  author: 'V. K. Saxena — design and build · 2026',
  figure: 'the repository',
  // [R] 30+ endpoint REST API, hierarchical tasks, file attachments, 3-tier RBAC
  // [GH] notes, email verification, health check
  abstract:
    'CORP is a REST API with 30+ endpoints for running team projects: projects hold tasks, tasks hold subtasks, and tasks can carry file attachments. Three roles decide who can do what, and account flows like email verification and password reset go out by email.',
  // [GH] Engineering focus: move beyond basic CRUD; built from a written PRD
  problem:
    'Most project-management tutorials stop at CRUD. CORP was built from a written PRD to work out the parts that make a backend real: authentication, permissions and the links between projects, tasks and subtasks.',
  method: {
    // [GH] example API flow: register, verify email, login, JWT, project, members, tasks, subtasks
    intro:
      'Routes live under /api/v1 in groups for auth, projects, tasks, notes and a health check. A user registers, verifies their email and logs in for a JWT, with a refresh token to renew it. From there they create or join a project, add members, and break the work into tasks and subtasks that move from TODO to IN PROGRESS to DONE.',
    steps: [
      { label: 'Register' },
      { label: 'Verify email', guard: true },
      { label: 'Login · JWT' },
      { label: 'Role check', guard: true },
      { label: 'Project' },
      { label: 'Task' },
      { label: 'Subtask' },
    ],
    caption: 'Fig. B — request flow. Infrared marks the checks every user passes before touching a project.',
  },
  guardrails: {
    heading: 'Access control',
    // [GH] Admin / Project Admin / Member; enforced in middleware at the API layer; bcrypt,
    // refresh tokens, input validation, CORS, secure uploads (Multer)
    body: 'There are three roles. An Admin can do everything. A Project Admin manages tasks and subtasks inside their projects. A Member can see the project and mark the subtasks assigned to them as done. The rules are enforced in middleware at the API layer, so they hold the same way for projects, tasks, subtasks, members and notes. Passwords are hashed with bcrypt, inputs are validated, and uploads go through Multer.',
  },
  results: [
    { value: '30+', label: 'REST endpoints' },
    { value: '3', label: 'roles, enforced in middleware' },
    { value: '3', label: 'task states' },
    { value: '10', label: 'auth endpoints' },
  ],
  // [R] stack line; [GH] Mongoose
  stack: ['Node.js', 'Express', 'MongoDB', 'Mongoose', 'JWT', 'bcrypt', 'Multer', 'Nodemailer'],
  facts: [
    '[R] a 30+ endpoint REST API',
    '[R] 3-tier RBAC; [GH] Admin, Project Admin, Member',
    '[GH] TODO → IN PROGRESS → DONE (3 states)',
    '[GH] the auth route table lists 10 endpoints',
  ],
  sources: ['Owner resume (CORP Project Manager, 2026)', 'https://github.com/creed-online/CORP-Project-Manager (README)'],
}
