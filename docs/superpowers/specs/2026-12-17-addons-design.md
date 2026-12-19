# Add-ons: plan

Draft, 2026-12-17. Nothing here is built.

## Intent

Station should fit a student, an apprentice, a creator or a tutor without showing everyone everything. Each add-on is a
section made for one job, as finished as Finances or 75 Hard, that a person turns on.

**Success:** someone picks what they do, turns on two or three add-ons, and has real things in them within ten minutes,
by hand or through their assistant.

**Not this:** a table builder, plugins that run other people's code, or a page that is only a list with extra columns.
Every add-on must work something out or remind you of something. If it can't, it should be a note.

## What already exists

| Asked for | In Station today | So |
|---|---|---|
| Assignments, exams | Tasks with due dates, shown in Today and the calendar | They stay tasks, with a course and a type |
| Class times | Repeating events | Reuse |
| Group project | Projects with tasks, links, files and notes | A project linked to a course |
| Content | Writing: a board from idea to published | Content Studio extends it |
| Hours | Time tracker: entries with an area, day, week and reports | Hours adds logs on top |
| Client payments | Finances: Pending ("owes you") becomes income once paid | Reuse |
| Master resume, references, people | Nothing | New |

## Shared parts

Built once, so the add-ons work together.

1. **People.** One record per person: name, how you know them, organisation, contact details, last contact, next
   follow-up, notes. Professors, teammates, coffee chats, mentors, references, clients and students are the same person
   with different roles. A coffee chat can become a reference without typing anything again.
2. **Dates.** Anything you must do is a task. Deadlines from applications, certificates and follow-ups also show in the
   calendar and Today, the way publishing dates do now.
3. **Boards.** The Writing board (drag between stages) becomes a shared part for applications, clients and content.
4. **Loading.** An add-on's file loads only when it is on, so people with none don't pay for eight.

## The add-ons

### 1. Academics

- **Term view:** courses with colours, what's due this week, and countdowns to exams.
- **Course page:** code, professor and TAs (email, office hours), D2L link, class times, outline file, notes, and its
  assignments, labs, quizzes and exams.
- **Grades:**
  - Weights per course, in groups such as "Labs 20%, best 8 of 10", entered by you or your assistant from the outline.
  - The letter scale is editable per course, since outlines differ.
  - Shows four things: average so far, points earned out of 100, current letter, and what you need on the rest for a
    target, such as "78% on the final for an A-".
  - GPA for the term and overall.
- **Group project:** team members and roles, team folder link, meeting times, who owns which task.
- **Review:** topics marked none, rookie, ranger or retired with the last review date, as in the Notion dashboard. The
  oldest and weakest come up first.
- **D2L:** Station doesn't sign in to D2L. An assistant connected to both reads the syllabus, due dates and grades
  there and puts them here, so Station never holds a university password.

### 2. Applications

One add-on, with separate boards chosen when you add it. Each has its own stages and fields.

- **Scholarships:** Not started, In progress, Submitted, Won, Lost. Amount, deadline, eligibility, priority, essays,
  references asked. Shows total applied for and won.
- **Jobs:** Found, Applied, Outreach sent, Interviewing, Offer, Rejected, Parked, Expired. Fit, why it fits, city, link,
  contact (a person), follow-up date. Shows what closes this week and who to chase.
- **School and programs:** same shape as scholarships, with required documents.
- Essays can be reused: past answers are searchable by question.

### 3. Network

Coffee chats and mentorship in one add-on, because it is the same people.

- **Coffee chats:** To contact, Reached out, Scheduled, Done, No response. Why them, questions to ask, what you learned,
  thank-you and follow-up reminders.
- **Mentorship:** for a person marked as mentor or mentee: goals, meeting notes, what each of you said you'd do.
- **Keep in touch:** how often you want to talk to someone, and who is overdue.

### 4. Experiences

A master resume.

- Work, research, volunteering, projects, awards, education, and certificates. Each has dates, skills, results with
  numbers, several versions of its bullet points, and proof (files or links).
- **Build a resume:** pick entries and bullets, then print or save it. An assistant can draft the pick for one job.
- **References:** people who agreed, how they know you, what they can speak to, when you last asked, and for what. Warns
  when one person has been asked a lot lately.
- **Certificates and tickets:** expiry dates with reminders (First Aid, WHMIS, H2S, driver's licence).

### 5. Hours

Logs on top of the time tracker. Start from a template:

- **Trades:** hours per period against the minimum in your record book, by employer and kind of work.
- **Professional (such as APEGA):** months of experience by employer and validator, plus examples written under each
  competency. APEGA measures time and competencies, not only hours, so an hour count alone would mislead.
- **Volunteering, practicum, or your own:** a target, an organisation and a supervisor.

Every log has a supervisor (a person), a "confirmed" mark with the date and proof, and a printable summary. The page says
plainly that this is your own copy: the official record book or portal is still what counts.

### 6. Content Studio

Writing keeps working as it is. This adds, for creators:

- Platform and format, hook, script, shot list, and shoot days in the calendar.
- One idea, several posts: the same piece on different platforms.
- Numbers per post, typed in, with what worked by format and topic.

### 7. Clients

Separate from Network: this one is about money and deadlines.

- Lead, Talking, Proposal sent, Active, Finished, Lost. Where they came from, value, next step.
- An active client gets a project for the work. Amounts go to Pending in Finances until paid.
- Where clients come from, and how many leads turn into work.

### 8. Tutoring

- **Student page:** grade, courses, goals, school marks over time, parent contact, rate.
- **After each session:** what you covered, how each topic went, homework, and what to do next.
- **Before each session:** a short brief: last time, weak topics, homework, next test.
- Sessions are in the calendar. Unpaid ones go to Pending.
- Students are often minors. Use a first name or initials, and this is never shared with an assistant unless ticked
  separately.

### Other ideas

| Idea | For | Why it isn't just a table |
|---|---|---|
| Shifts and pay | Trades, part-time work | Rotations in the calendar, overtime, and expected pay against what arrived |
| Job log | Trades, contractors | Daily site notes and photos by job, materials, printable for a dispute or invoice |
| Home and car | Everyone | Upkeep that comes round by date or distance, with warranties and receipts |
| Reading | Everyone | Progress, highlights and what to read next |

Suggested: build Shifts and pay, and Home and car, after the eight above. Wait for requests on the other two.

## Choosing add-ons

A popup is too small for twelve. The library becomes its own page:

- **Packs first:** Student, Job hunting, Trades, Creator, Tutor or freelancer. One tap turns on a set, and you can untick.
- **A page per add-on:** what it does, a picture with example data, what it works with, and what it adds to the sidebar.
- **Yours:** the ones that are on, with Open and Remove. Removing hides it and keeps everything, as now.
- **New accounts** are asked "What do you want Station for?" and get a pack suggested.
- **Sidebar:** add-ons get their own group, so Life areas doesn't keep growing.

```
Add-ons
What do you do?   [ Student ]  [ Job hunting ]  [ Trades ]  [ Creator ]  [ Tutor ]

School              Career                      Work
 Academics   Added   Applications      Add       Hours       Add
 Tutoring    Add     Network           Add       Clients     Add
                     Experiences       Add       Content     Add
```

## Assistants

- Each add-on is a separate tick on an access key, off by default. Network, Clients and Tutoring hold other people's
  details, so their ticks say so.
- Small local models choose badly from long lists of tools. The add-ons share three (list, add, edit) that take the kind
  of item, instead of five tools each.
- The same limits apply as for tasks: no deleting, marked edits, an hourly cap.

## Build order

0. Put assistant write access live (finished and tested, not committed).
1. The Add-ons page, People, loading on demand, then **Academics**, to be ready for January.
2. **Experiences** and **Hours**.
3. **Applications** and **Network**, which use Experiences, references and People.
4. **Tutoring**, **Clients**, **Content Studio**.
5. Shifts and pay, Home and car.

Each step goes live by itself. Each add-on gets a layout to react to before it is built.

## Approaches considered

- **A tracker builder:** rejected. It feels like a table, because it is one.
- **Separate add-ons that don't share anything:** quicker to start, but the same person would be typed in four times.
- **Curated add-ons on shared parts:** chosen here.

## To decide

1. Is one Applications add-on with separate boards right, or should Scholarships and Jobs be separate add-ons?
2. Should Academics bring over the current Notion courses and items, or start empty in January?
3. Which tutoring app should Tutoring follow? None was found in the projects folder.
