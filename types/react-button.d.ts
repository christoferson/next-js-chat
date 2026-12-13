// Firefox restores a button's dynamic `disabled` state on reload, so the server-rendered
// HTML no longer matches what React expects (hydration mismatch). MDN (<button>): setting
// autocomplete="off" disables that. React passes `autoComplete` through, but its types only
// declare it for inputs/selects/forms — add it for buttons.
import "react";

declare module "react" {
  interface ButtonHTMLAttributes<T> {
    autoComplete?: string;
  }
}
