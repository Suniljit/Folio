import { ExposureSection } from "./ExposureSection";
import { PremiumSection } from "./PremiumSection";
import { ResultsSection } from "./ResultsSection";

export function IncomeView() {
  return (
    <>
      <ResultsSection />
      <div className="income-columns">
        <PremiumSection />
        <ExposureSection />
      </div>
    </>
  );
}
