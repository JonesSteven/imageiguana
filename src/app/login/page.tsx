import { requiresUsername } from "@/lib/auth";
import LoginForm from "./LoginForm";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  // Whether a username is needed is read on the server: the value itself never
  // reaches the browser, only whether to render the field.
  return <LoginForm showUsername={requiresUsername()} />;
}
