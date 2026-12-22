"use client"

import * as React from "react"
import { cn } from "cn"

// على نت بطيء المستخدم يكتب قبل ما React يصحى، والمكتوب ما يوصلش للحالة: الزر يفضل مقفول والخانة مليانة.
// أول ما الشاشة تصحى نبلّغ React باللي مكتوب، كأنه اتكتب دلوقتي.
function tellReact(el: HTMLInputElement, known: string) {
  const typed = el.value
  if (typed === known) return
  el.value = known
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, typed)
  el.dispatchEvent(new Event("input", { bubbles: true }))
}

function Input({ className, type, ref, ...props }: React.ComponentProps<"input">) {
  const own = React.useRef<HTMLInputElement>(null)
  const { value } = props
  const first = React.useRef(value)
  React.useEffect(() => {
    if (own.current && first.current !== undefined) tellReact(own.current, String(first.current))
  }, [])
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "h-12 w-full min-w-0 rounded-[14px] border border-input bg-card px-4 py-2 text-base transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
        className
      )}
      {...props}
      ref={(el) => { own.current = el; if (typeof ref === "function") return ref(el); if (ref) ref.current = el }}
    />
  )
}

export { Input }
