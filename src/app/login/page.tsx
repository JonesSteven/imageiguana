import { requiresUsername } from "@/lib/auth";
import LoginForm from "./LoginForm";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  // Whether a username is needed is read on the server: the value itself never
  // reaches the browser, only whether to render the field.
  return (
    <>
      <LoginForm showUsername={requiresUsername()} />
      <p className="fixed bottom-2 inset-x-0 text-center text-[10px] text-neutral-700">
        build {process.env.NEXT_PUBLIC_BUILD_STAMP ?? "unknown"}
      </p>
    </>
  );
}
