import { Icon } from "@/components/ui/Icon";
import s from "./TraderAuth.module.css";

export function SignupSteps({ current }: { current: number }) {
  return (
    <ol aria-label="Sign-up steps" className={s.steps}>
      {["Details", "Email", "Password"].map((label, i) => (
        <li key={label} aria-current={i === current ? "step" : undefined} data-done={i < current}>
          <b aria-hidden="true">
            {i + 1}
            <Icon name="check" size={16} strokeWidth={2.2} />
          </b>
          {label}
          {i < current && <span className="sr-only"> (done)</span>}
          {i < 2 && <i aria-hidden="true" />}
        </li>
      ))}
    </ol>
  );
}
