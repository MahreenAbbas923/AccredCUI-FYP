import { LoginForm } from "../../components/auth/LoginForm";

const NOTICES = {
  "password-changed": "Your password has been changed. Sign in with your new password.",
};

export default async function LoginPage({ searchParams }) {
  const { notice } = await searchParams;
  return <LoginForm notice={NOTICES[notice] ?? null} />;
}
