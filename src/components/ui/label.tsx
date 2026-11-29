import * as React from "react"
import { cn } from "cn"
import { Label as LabelPrimitive } from "radix-ui"

const CONTROL = 'input, select, textarea, [role="combobox"]'

function Label({
  className,
  htmlFor,
  ...props
}: React.ComponentProps<typeof LabelPrimitive.Root>) {
  const id = React.useId()
  const ref = React.useRef<HTMLLabelElement>(null)
  // A label written just before its control (<Label>Date</Label><Input />) names it for screen readers
  // and focuses it on click, without every form wiring htmlFor and id by hand. An explicit htmlFor wins.
  // A label in a row of its own with a hint beside it (fill/FillForm.tsx, Field) names the control under that row.
  React.useEffect(() => {
    const el = ref.current
    if (!el || htmlFor) return
    const find = (n?: Element | null) => (n?.matches(CONTROL) ? n : n?.querySelector(CONTROL))
    const control = find(el.nextElementSibling) ?? find(el.parentElement?.nextElementSibling)
    if (!control) return
    control.id ||= id
    el.htmlFor = control.id
  })
  return (
    <LabelPrimitive.Root
      ref={ref}
      htmlFor={htmlFor}
      data-slot="label"
      className={cn(
        "flex items-center gap-2 text-sm leading-none font-medium select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
}

export { Label }
