import { ExposureSection } from "./ExposureSection";
import { PremiumSection } from "./PremiumSection";
import { ResultsSection } from "./ResultsSection";

export function IncomeView() {
  return (
    <>
      <div className="income-columns">
        <ResultsSection />
        <PremiumSection />
      </div>
      <ExposureSection />
    </>
  );
}
