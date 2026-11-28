# Family Document Vault

Responsive admin-only family document manager built with HTML, Bootstrap 5, CSS, jQuery and Supabase.

## Features
- Supabase email/password authentication (no public sign-up UI)
- Private Storage bucket
- RLS policies for folders, documents and storage objects
- Starter folders: Me, Wife, Daughter, Son, Father, Grandmother, Grandfather, Home, Land, Government, Education, Car, Bike
- Create nested folders
- Multi-file upload
- Search by document name and folder path
- Filter by folder and file type
- PDF/image preview using short-lived signed URLs
- Download and delete
- Responsive desktop/mobile layout

## 1. Create Supabase project
1. Create a project at https://supabase.com/dashboard.
2. Choose a region close to you.
3. In Authentication settings, disable public sign-ups.
4. In Authentication > Users, create your administrator user with email and a strong password.
5. Copy the Project URL and publishable key from Project Settings > API Keys.

## 2. Create database and bucket
1. Open SQL Editor in Supabase.
2. Open `supabase-schema.sql`, copy the entire script and run it.
3. The script creates the tables, RLS policies and private `family-documents` bucket.
4. Do not make the bucket public.

## 3. Configure the frontend
Edit `js/config.js`:
- `SUPABASE_URL`: your project URL
- `SUPABASE_PUBLISHABLE_KEY`: your publishable key
- Keep bucket name `family-documents`

Never put a service-role/secret key in browser code.

## 4. Run locally
Use a local web server (not file://). For example, with Python installed:
```bash
python -m http.server 8000
```
Then open http://localhost:8000.

You can also use VS Code Live Server.

## 5. Deploy
Upload the project files (except any local secrets) to a private/public GitHub repository as appropriate, then enable GitHub Pages or deploy to Netlify. The app itself contains only the public/publishable Supabase key; security comes from RLS policies.

## Storage path
Objects are stored as:
`<auth-user-uuid>/<folder-uuid>/<timestamp>_<random-id>_<safe-filename>`

The database stores the original document name and storage path. Folder names can be changed without renaming storage objects.

## Important security notes
- This starter is intended for one administrator account. Create the account manually in Supabase Auth and disable public sign-ups.
- RLS ensures each signed-in user can access only rows/files under their own auth UUID. If you later add other family logins, this policy must be redesigned to use explicit family membership and role tables.
- Do not share signed URLs. They are temporary bearer links valid for 60 seconds in this app.
- A browser-only app cannot guarantee secure local backups. This version uses cloud storage only, as requested. Keep in mind that the free plan does not provide a substitute for an independent backup.
- File type checks in the browser improve usability but are not sufficient against malicious uploads. For highly sensitive production use, consider server-side content inspection and malware scanning.
- This starter does not encrypt each file with a separate user-managed key. Supabase provides encryption at rest and HTTPS in transit; use strong account security and MFA.
- Deleting a folder that contains documents is restricted by the database. Delete its documents first. Folder deletion UI is intentionally not included in this starter to avoid accidental data loss.
