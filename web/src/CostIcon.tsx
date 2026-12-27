/** One stroke icon per cost category, in the contract's category order,
 * followed by the operator's fee. */
const PATHS = [
  "M3 13.5 21 6l-4.5 13-4-5.5zM12.5 13.5 21 6",
  "M3 19v-9m0 5h18m0 4v-6a3 3 0 0 0-3-3h-7v5M7 13a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  "M6 3v7a2.5 2.5 0 0 0 5 0V3M8.5 3v18M17 21v-7m0 0c-2 0-3-2-3-5.500S15.500 3 17 3z",
  "M12 6.500C10 5 7 4.500 3 5v13c4-.5 7 0 9 1.500 2-1.500 5-2 9-1.500V5c-4-.5-7 0-9 1.500zm0 0v13",
  "M12 20S3.500 15 3.500 9a4.500 4.500 0 0 1 8.500-2 4.500 4.500 0 0 1 8.500 2c0 6-8.500 11-8.500 11z",
  "M12 3l8 3v6c0 4.500-3.300 7.700-8 9-4.700-1.300-8-4.500-8-9V6zM8.500 12l2.500 2.500 4.500-5",
  "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
  "M4 8h16v11H4zM9 8V5h6v3M4 13h16M12 12v2",
];
export const FEE_ICON = 7;

export function CostIcon({ category }: { category: number | "vote" }) {
  return (
    <svg className="cost-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d={
          category === "vote"
            ? "M4 12H2v9h20v-9h-2M6 15V3h12v12M4 15h16M9 9l2 2 4-4"
            : PATHS[category]
        }
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
