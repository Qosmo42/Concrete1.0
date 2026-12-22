/* EduSphere ERP — Chart.js Shared Helpers */
window.EduCharts = {
  renderLineChart: function (canvasId, labels, data, label) {
    const el = document.getElementById(canvasId);
    if (!el || !window.Chart) return null;
    const ctx = el.getContext("2d");
    const gradient = ctx.createLinearGradient(0, 0, 0, 260);
    gradient.addColorStop(0, "rgba(37, 99, 235, 0.25)");
    gradient.addColorStop(1, "rgba(37, 99, 235, 0.01)");
    return new Chart(ctx, {
      type: "line",
      data: {
        labels: labels,
        datasets: [{
          label: label || "Count",
          data: data,
          borderColor: "#2563EB",
          backgroundColor: gradient,
          borderWidth: 2.6,
          fill: true,
          tension: 0.36,
          pointBackgroundColor: "#FFFFFF",
          pointBorderColor: "#2563EB",
          pointBorderWidth: 2.5,
          pointRadius: 4,
          pointHoverRadius: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: "#0F172A",
            titleFont: { family: "Plus Jakarta Sans", weight: "700" },
            bodyFont: { family: "Plus Jakarta Sans" },
            padding: 10,
            cornerRadius: 8
          }
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: "#64748B", font: { size: 12 } } },
          y: {
            beginAtZero: true,
            ticks: { precision: 0, color: "#64748B", font: { size: 12 } },
            grid: { color: "#F1F5F9" }
          }
        }
      }
    });
  },

  renderDoughnutChart: function (canvasId, labels, data, colors) {
    const el = document.getElementById(canvasId);
    if (!el || !window.Chart) return null;
    const total = data.reduce((a, b) => a + b, 0);
    return new Chart(el.getContext("2d"), {
      type: "doughnut",
      data: {
        labels: labels,
        datasets: [{
          data: total > 0 ? data : [1],
          backgroundColor: total > 0 ? colors : ["#E2E8F0"],
          borderWidth: 0,
          hoverOffset: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "72%",
        plugins: {
          legend: {
            position: "bottom",
            labels: {
              usePointStyle: true,
              pointStyle: "circle",
              padding: 14,
              color: "#334155",
              font: { size: 12, family: "Plus Jakarta Sans", weight: "600" }
            }
          },
          tooltip: {
            enabled: total > 0,
            backgroundColor: "#0F172A",
            padding: 10,
            cornerRadius: 8
          }
        }
      }
    });
  },

  renderBarChart: function (canvasId, labels, datasets) {
    const el = document.getElementById(canvasId);
    if (!el || !window.Chart) return null;
    return new Chart(el.getContext("2d"), {
      type: "bar",
      data: { labels: labels, datasets: datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: "top",
            labels: { usePointStyle: true, boxWidth: 8, font: { size: 12 } }
          },
          tooltip: {
            backgroundColor: "#0F172A",
            padding: 10,
            cornerRadius: 8
          }
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: "#64748B" } },
          y: {
            beginAtZero: true,
            ticks: { precision: 0, color: "#64748B" },
            grid: { color: "#F1F5F9" }
          }
        }
      }
    });
  }
};
