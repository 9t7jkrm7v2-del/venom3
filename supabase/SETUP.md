# Supabase setup (coach / trainee sync)

1. **SQL Editor → New query** → paste `migrations/0001_coach_trainees.sql` → Run.
2. **Authentication → URL Configuration**
   - Site URL: `https://9t7jkrm7v2-del.github.io/venom3/`
   - Redirect URLs: add the same URL.
3. **Authentication → Sign In / Providers → Email**: keep *Confirm email* ON.
4. **Authentication → Policies / Password**: minimum length 10.
5. **Authentication → Multi-Factor**: TOTP enabled (on by default). Coach access requires it (enforced in the database).
6. Sign up in the app (Profile → Account & sync), confirm the email, then run `make_coach.sql` with your email.
7. In the app: Profile → Account → set up two-step verification, then *My trainees* → *Invite a trainee*.

Never put the **secret** key or the database password in the app or the repository. The app only uses the
publishable key; everything is protected by the Row Level Security rules in the migration
(tested by `tests/run.sh`).
