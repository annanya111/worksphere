-- ============================================================================
-- WorkSphere Seed: Optional Reusable Project Templates Only
-- Zero synthetic employees, zero preloaded projects, zero demo workspaces.
-- Every newly provisioned company begins with a clean, empty workspace.
-- ============================================================================

INSERT INTO public.project_templates (
  key,
  name,
  category,
  description,
  default_priority,
  is_system,
  tasks_json
)
VALUES
  (
    'annual-cultural-festival',
    'Annual Cultural Festival',
    'Cultural Events',
    'Full event lifecycle for stage curation, artist hospitality, sound & lighting, and patron invitations.',
    'urgent',
    true,
    '[
      {"title": "Book auditorium & acoustic engineering partner", "description": "Lock venue dates and inspect stage audio acoustics.", "priority": "urgent", "offsetStartDays": 0, "offsetDueDays": 7, "labels": ["Venue", "Production"]},
      {"title": "Confirm performer schedule & accompaniment roster", "description": "Coordinate vocal, instrumental, and dance faculty slots.", "priority": "high", "offsetStartDays": 4, "offsetDueDays": 14, "labels": ["Program"]},
      {"title": "Publish digital invitations & brochure", "description": "Distribute patron passes and event itinerary.", "priority": "medium", "offsetStartDays": 10, "offsetDueDays": 20, "labels": ["Design", "Outreach"]},
      {"title": "Conduct full dress rehearsal & green-room briefing", "description": "Verify stage lighting cues and microphone checks.", "priority": "high", "offsetStartDays": 22, "offsetDueDays": 27, "labels": ["Operations"]}
    ]'::jsonb
  ),
  (
    'student-admissions',
    'Student Admissions',
    'Academic Administration',
    'Manage prospectus updates, inquiry intake, audition scheduling, and fee enrollment.',
    'high',
    true,
    '[
      {"title": "Update admissions brochure & online intake form", "description": "Review batch timings, faculty availability, and fee schedule.", "priority": "high", "offsetStartDays": 0, "offsetDueDays": 5, "labels": ["Admissions"]},
      {"title": "Schedule placement & audition interviews", "description": "Assign rooms and faculty panels for incoming applicants.", "priority": "high", "offsetStartDays": 6, "offsetDueDays": 15, "labels": ["Faculty"]},
      {"title": "Verify enrollment documents & issue ID cards", "description": "Confirm records and publish final batch allocation.", "priority": "medium", "offsetStartDays": 14, "offsetDueDays": 22, "labels": ["Administration"]}
    ]'::jsonb
  ),
  (
    'examination-management',
    'Examination Management',
    'Academic Assessment',
    'Coordinate theory & practical exam calendars, external examiners, hall tickets, and result tabulation.',
    'high',
    true,
    '[
      {"title": "Publish theory & practical examination timetable", "description": "Finalize dates without batch conflicts.", "priority": "urgent", "offsetStartDays": 0, "offsetDueDays": 5, "labels": ["Academic"]},
      {"title": "Confirm external examiners & accompanists", "description": "Send formal letters and arrange travel hospitality.", "priority": "high", "offsetStartDays": 3, "offsetDueDays": 12, "labels": ["Examiners"]},
      {"title": "Distribute student hall tickets", "description": "Verify eligibility and release admit slips.", "priority": "medium", "offsetStartDays": 10, "offsetDueDays": 18, "labels": ["Operations"]},
      {"title": "Audit mark sheets & ratify results", "description": "Cross-check practical and theory scores for release.", "priority": "urgent", "offsetStartDays": 20, "offsetDueDays": 26, "labels": ["Moderation"]}
    ]'::jsonb
  ),
  (
    'certificate-distribution',
    'Certificate Distribution',
    'Graduation & Records',
    'Track diploma calligraphy, signatory seals, verification logs, and convocation handover.',
    'medium',
    true,
    '[
      {"title": "Audit verified pass list & spelling proofs", "description": "Double-check graduate names and honors grades.", "priority": "high", "offsetStartDays": 0, "offsetDueDays": 6, "labels": ["Records"]},
      {"title": "Print certificates & emboss institutional seal", "description": "Complete print batch and obtain Principal signatures.", "priority": "urgent", "offsetStartDays": 7, "offsetDueDays": 14, "labels": ["Print"]},
      {"title": "Organize convocation distribution desk", "description": "Prepare candidate sign-off register and folders.", "priority": "medium", "offsetStartDays": 15, "offsetDueDays": 21, "labels": ["Event"]}
    ]'::jsonb
  ),
  (
    'workshop-management',
    'Workshop Management',
    'Workshops & Masterclasses',
    'Organize visiting artist masterclasses, participant registrations, instrument prep, and feedback.',
    'medium',
    true,
    '[
      {"title": "Finalize workshop syllabus & guest artist brief", "description": "Confirm session topics and demonstration needs.", "priority": "high", "offsetStartDays": 0, "offsetDueDays": 5, "labels": ["Curriculum"]},
      {"title": "Open participant registration & confirm seating", "description": "Track seat capacity and issue confirmations.", "priority": "medium", "offsetStartDays": 5, "offsetDueDays": 12, "labels": ["Outreach"]},
      {"title": "Set up studio instruments & recording gear", "description": "Inspect tanpura, tabla, and AV capture before session.", "priority": "high", "offsetStartDays": 12, "offsetDueDays": 15, "labels": ["Logistics"]}
    ]'::jsonb
  ),
  (
    'website-maintenance',
    'Website Maintenance',
    'Digital Presence',
    'Periodic content updates, event notices, performance monitoring, and accessibility reviews.',
    'medium',
    true,
    '[
      {"title": "Update upcoming events & calendar notices", "description": "Refresh banners, dates, and inquiry links.", "priority": "medium", "offsetStartDays": 0, "offsetDueDays": 4, "labels": ["Content"]},
      {"title": "Verify forms, SSL & broken link checks", "description": "Test submission routing and page load health.", "priority": "high", "offsetStartDays": 3, "offsetDueDays": 8, "labels": ["Technical"]},
      {"title": "Run mobile responsiveness & WCAG audit", "description": "Confirm accessible contrast and keyboard navigation.", "priority": "medium", "offsetStartDays": 7, "offsetDueDays": 12, "labels": ["QA"]}
    ]'::jsonb
  ),
  (
    'custom-project',
    'Custom Project',
    'General',
    'Clean starting milestone structure ready to customize for any departmental initiative.',
    'low',
    true,
    '[
      {"title": "Define scope, stakeholders & target deliverables", "description": "Outline key outcomes and timeline.", "priority": "medium", "offsetStartDays": 0, "offsetDueDays": 4, "labels": ["Planning"]},
      {"title": "Assign core team responsibilities", "description": "Allocate task leads and review dates.", "priority": "medium", "offsetStartDays": 3, "offsetDueDays": 8, "labels": ["Coordination"]}
    ]'::jsonb
  )
ON CONFLICT (key) DO UPDATE SET
  name = EXCLUDED.name,
  category = EXCLUDED.category,
  description = EXCLUDED.description,
  default_priority = EXCLUDED.default_priority,
  tasks_json = EXCLUDED.tasks_json,
  is_system = true;
