
import { useMemo, useState } from "react";
import {
  Zap,
  Wallet,
  TrendingDown,
  Clock,
  Flame,
} from "lucide-react";

function EnergyCostEstimator({ duration, heating }) {
  const [heaterPower, setHeaterPower] = useState(2);
  const [tariff, setTariff] = useState(8);
  const [dailyHours, setDailyHours] = useState(
    Math.min(duration, 8)
  );

  const estimate = useMemo(() => {
    const hours = Math.max(0, Number(dailyHours) || 0);
    const power = Math.max(0, Number(heaterPower) || 0);
    const rate = Math.max(0, Number(tariff) || 0);

    const selectedCost = power * hours * rate;
    const simulationCost = power * duration * rate;

    return {
      selectedCost,
      simulationCost,
      dailyEnergy: power * hours,
      monthlyCost: selectedCost * 30,
      heatingOffCost: 0,
    };
  }, [heaterPower, tariff, dailyHours, duration]);

  const money = (value) =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    }).format(value);

  return (
    <div className="panel room-details">
      <div className="panel-heading">
        <div>
          <div className="eyebrow">ENERGY INSIGHTS</div>
          <h2>Heating Cost Estimator</h2>
          <p className="panel-subtitle">
            Estimate electricity use and compare heating scenarios.
          </p>
        </div>
        <Zap size={22} />
      </div>

      <div className="dashboard-grid">
        <div className="control-group">
          <div className="control-label">
            <span>
              <Flame size={16} /> Heater power
            </span>
            <strong>{heaterPower} kW</strong>
          </div>

          <input
            type="range"
            min="0.5"
            max="5"
            step="0.5"
            value={heaterPower}
            onChange={(event) =>
              setHeaterPower(Number(event.target.value))
            }
          />

          <div className="range-labels">
            <span>0.5 kW</span>
            <span>5 kW</span>
          </div>
        </div>

        <div className="control-group">
          <div className="control-label">
            <span>
              <Wallet size={16} /> Electricity tariff
            </span>
            <strong>₹{tariff}/kWh</strong>
          </div>

          <input
            type="range"
            min="1"
            max="20"
            step="0.5"
            value={tariff}
            onChange={(event) =>
              setTariff(Number(event.target.value))
            }
          />

          <div className="range-labels">
            <span>₹1</span>
            <span>₹20 per unit</span>
          </div>
        </div>

        <div className="control-group">
          <div className="control-label">
            <span>
              <Clock size={16} /> Daily heating hours
            </span>
            <strong>{dailyHours} hours</strong>
          </div>

          <input
            type="range"
            min="0"
            max="24"
            step="1"
            value={dailyHours}
            onChange={(event) =>
              setDailyHours(Number(event.target.value))
            }
          />

          <div className="range-labels">
            <span>0 hours</span>
            <span>24 hours</span>
          </div>
        </div>
      </div>

      <div className="metric-grid">
        <div className="metric-card">
          <div className="metric-top">
            <span>ESTIMATED DAILY COST</span>
            <Wallet size={18} />
          </div>
          <strong className="metric-number">
            {money(estimate.selectedCost)}
          </strong>
          <p>For {dailyHours} heating hours</p>
        </div>

        <div className="metric-card">
          <div className="metric-top">
            <span>ESTIMATED MONTHLY COST</span>
            <TrendingDown size={18} />
          </div>
          <strong className="metric-number">
            {money(estimate.monthlyCost)}
          </strong>
          <p>Assuming the same use for 30 days</p>
        </div>

        <div className="metric-card">
          <div className="metric-top">
            <span>ENERGY CONSUMPTION</span>
            <Zap size={18} />
          </div>
          <strong className="metric-number">
            {estimate.dailyEnergy.toFixed(1)} kWh
          </strong>
          <p>Estimated units per day</p>
        </div>

        <div className="metric-card">
          <div className="metric-top">
            <span>SIMULATION PERIOD COST</span>
            <Flame size={18} />
          </div>
          <strong className="metric-number">
            {money(estimate.simulationCost)}
          </strong>
          <p>For the selected {duration}-hour period</p>
        </div>
      </div>

      <div className="insight-card">
        <div className="insight-icon">
          <TrendingDown size={21} />
        </div>
        <div>
          <span className="eyebrow">COST INSIGHT</span>
          <h3>
            {dailyHours === 0
              ? "No heating energy estimated."
              : `Estimated monthly heating cost: ${money(
                  estimate.monthlyCost
                )}`}
          </h3>
          <p>
            At {heaterPower} kW and ₹{tariff} per unit,
            {` ${dailyHours} hours of daily heating uses approximately `}
            {estimate.dailyEnergy.toFixed(1)} units per day.
            This is a simple full-power estimate, not a measured
            electricity reading.
          </p>
        </div>
      </div>

      <p className="panel-subtitle">
        Assumptions: constant heater power, user-entered electricity
        tariff, and 30 days per month. Actual bills may differ due to
        thermostat cycling, heater efficiency, and electricity billing
        rules. Heating OFF cost is shown as zero incremental heater
        consumption; other household electricity use is excluded.
      </p>
    </div>
  );
}

export default EnergyCostEstimator;
