/**
 * The Archived page's column, for the top bar over it (AppContent), which
 * still composes its title row from Tailwind utilities: `px-6` has to beat
 * that row's own `px-4` there, which only a utility can do until the row is
 * StyleX. The page itself wears the same column from components/Archived.
 */
export const ARCHIVED_PAGE_COLUMN = "mx-auto w-full max-w-page px-6";
