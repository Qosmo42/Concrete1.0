export function DbMark(props: React.ComponentProps<"svg">) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 99 55"
      aria-hidden
      {...props}
    >
      <path
        fill="currentColor"
        d="M11 44H33V55H0V0H33V11H11V44ZM44 44H33V11H44V44ZM66 44H88V55H55V0H88V11H66V22H88V33H66V44ZM99 22H88V11H99V22ZM99 44H88V33H99V44Z"
      />
    </svg>
  )
}

export function getDbMarkSVG() {
  return `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 99 55"><path fill="currentColor" d="M11 44H33V55H0V0H33V11H11V44ZM44 44H33V11H44V44ZM66 44H88V55H55V0H88V11H66V22H88V33H66V44ZM99 22H88V11H99V22ZM99 44H88V33H99V44Z"/></svg>`
}
