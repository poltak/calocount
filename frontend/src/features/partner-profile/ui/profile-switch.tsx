import type { Profile } from "@app/common/features/core/utils/profile";
import { Link } from "react-router";
import { cx } from "../../core/utils/class-names.js";

const LOGS = [
  { profile: "owner", to: "/owner", label: "Owner" },
  { profile: "partner", to: "/owner/partner", label: "Partner" },
] as const;

/** The links between the owner's log and the partner's log. The partner page keeps them even when the profile is off, so a page that lost its profile still links back. */
export function ProfileSwitch({
  profile,
  partnerProfileEnabled,
  disabled,
}: {
  profile: Profile;
  partnerProfileEnabled: boolean;
  /** True while a change runs. To leave the page cancels its requests, and the change with them. */
  disabled: boolean;
}) {
  if (!partnerProfileEnabled && profile !== "partner") {
    return null;
  }
  return (
    <nav className="profile-switch" aria-label="Profile">
      {LOGS.map((log) => (
        <Link
          key={log.profile}
          className={cx(
            "profile-switch-link",
            profile === log.profile && "active",
          )}
          to={log.to}
          aria-current={profile === log.profile ? "page" : undefined}
          aria-disabled={disabled}
          onClick={(event) => {
            if (disabled) {
              event.preventDefault();
            }
          }}
        >
          {log.label}
        </Link>
      ))}
    </nav>
  );
}
