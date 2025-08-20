// DOM Elements
const elements = {
  lastUpdated: document.getElementById('lastUpdated'),
  globalCases: document.getElementById('globalCases'),
  globalActive: document.getElementById('globalActive'),
  globalRecovered: document.getElementById('globalRecovered'),
  globalDeaths: document.getElementById('globalDeaths'),
  globalTodayCases: document.getElementById('globalTodayCases'),
  globalRecoveryRate: document.getElementById('globalRecoveryRate'),
  globalDeathRate: document.getElementById('globalDeathRate'),
  todayCasesBar: document.getElementById('todayCasesBar'),
  todayRecoveredBar: document.getElementById('todayRecoveredBar'),
  todayCasesProgress: document.getElementById('todayCasesProgress'),
  todayRecoveredProgress: document.getElementById('todayRecoveredProgress'),
  totalVaccinated: document.getElementById('totalVaccinated'),
  fullyVaccinated: document.getElementById('fullyVaccinated'),
  boosterDoses: document.getElementById('boosterDoses'),
  countryTableBody: document.getElementById('countryTableBody'),
  countryLoading: document.getElementById('countryLoading'),
  countryTableContainer: document.getElementById('countryTableContainer'),
  indiaCases: document.getElementById('indiaCases'),
  indiaActive: document.getElementById('indiaActive'),
  indiaRecovered: document.getElementById('indiaRecovered'),
  indiaDeaths: document.getElementById('indiaDeaths'),
  indiaTodayCases: document.getElementById('indiaTodayCases'),
  indiaRecoveryRate: document.getElementById('indiaRecoveryRate'),
  indiaDeathRate: document.getElementById('indiaDeathRate'),
  stateTableBody: document.getElementById('stateTableBody'),
  indiaLoading: document.getElementById('indiaLoading'),
  indiaStats: document.getElementById('indiaStats'),
  districtSection: document.getElementById('districtSection'),
  districtTitle: document.getElementById('districtTitle'),
  districtTableBody: document.getElementById('districtTableBody'),
  footerUpdate: document.getElementById('footerUpdate'),
  toggleDark: document.getElementById('toggleDark')
};

// Charts
let trendChart, countryChart, stateChart;

// Format numbers with commas
function formatNumber(num) {
  return num ? num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",") : "-";
}

// Calculate percentage
function calculatePercentage(part, total) {
  return total > 0 ? ((part / total) * 100).toFixed(2) : 0;
}

// Animate number counting
function animateNumber(el, value) {
  const duration = 1000;
  const stepTime = 10;
  const steps = duration / stepTime;
  let count = 0;
  const increment = value / steps;
  const interval = setInterval(() => {
    count += increment;
    if (count >= value) {
      el.textContent = formatNumber(value);
      clearInterval(interval);
    } else {
      el.textContent = formatNumber(Math.floor(count));
    }
  }, stepTime);
}

// Fetch data from API
async function fetchData(url) {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error('Network response was not ok');
    return await response.json();
  } catch (error) {
    console.error('Error fetching data:', error);
    return { error: 'Failed to fetch data' };
  }
}

// Dark Mode Toggle
elements.toggleDark.addEventListener('click', () => {
  document.body.classList.toggle('dark-mode');
  localStorage.setItem('darkMode', document.body.classList.contains('dark-mode'));
  
  // Update charts for dark mode
  if (trendChart) updateChartColors(trendChart);
  if (countryChart) updateChartColors(countryChart);
  if (stateChart) updateChartColors(stateChart);
});

// Check for saved dark mode preference
if (localStorage.getItem('darkMode') === 'true') {
  document.body.classList.add('dark-mode');
}

// Update chart colors based on dark mode
function updateChartColors(chart) {
  const isDark = document.body.classList.contains('dark-mode');
  const textColor = isDark ? '#f8f9fa' : '#212529';
  const gridColor = isDark ? '#4a5568' : '#e9ecef';
  
  if (chart.options.scales) {
    if (chart.options.scales.x) {
      chart.options.scales.x.ticks.color = textColor;
      chart.options.scales.x.grid.color = gridColor;
    }
    if (chart.options.scales.y) {
      chart.options.scales.y.ticks.color = textColor;
      chart.options.scales.y.grid.color = gridColor;
    }
  }
  
  chart.update();
}

// Load global data
async function loadGlobalData() {
  const global = await fetchData('/api/global');
  if (global && !global.error) {
    animateNumber(elements.globalCases, global.cases);
    animateNumber(elements.globalActive, global.active);
    animateNumber(elements.globalRecovered, global.recovered);
    animateNumber(elements.globalDeaths, global.deaths);

    elements.globalTodayCases.textContent = `+${formatNumber(global.todayCases)} today`;
    elements.globalRecoveryRate.textContent = `${calculatePercentage(global.recovered, global.cases)}% recovery rate`;
    elements.globalDeathRate.textContent = `${calculatePercentage(global.deaths, global.cases)}% fatality rate`;
    elements.lastUpdated.textContent = `Last updated: ${new Date(global.updated).toLocaleString()}`;
    elements.footerUpdate.textContent = `Last fetched: ${new Date().toLocaleString()}`;

    elements.todayCasesBar.textContent = formatNumber(global.todayCases);
    elements.todayRecoveredBar.textContent = formatNumber(global.todayRecovered);
    elements.todayCasesProgress.style.width = `${calculatePercentage(global.todayCases, global.cases)}%`;
    elements.todayRecoveredProgress.style.width = `${calculatePercentage(global.todayRecovered, global.cases)}%`;
    return true;
  }
  return false;
}

// Load vaccination data
async function loadVaccinationData() {
  const data = await fetchData('/api/vaccinations');
  if (data && !data.error) {
    animateNumber(elements.totalVaccinated, data.total);
    animateNumber(elements.fullyVaccinated, data.fullyVaccinated);
    animateNumber(elements.boosterDoses, data.booster);
    return true;
  }
  return false;
}

// Load trend data
async function loadTrendData() {
  const history = await fetchData('/api/global/history');
  if (!history || history.error) return;

  const dates = Object.keys(history.cases || {}).slice(-14);
  const values = Object.values(history.cases || {}).slice(-14);
  const ctx = document.getElementById('trendChart').getContext('2d');

  if (trendChart) trendChart.destroy();
  trendChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: dates.map(date => new Date(date).toLocaleDateString()),
      datasets: [{
        label: 'Daily Cases',
        data: values,
        borderColor: 'rgba(220, 53, 69, 1)',
        backgroundColor: 'rgba(220, 53, 69, 0.1)',
        fill: true,
        tension: 0.3
      }]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { display: true }
      },
      scales: {
        x: {
          ticks: {
            color: document.body.classList.contains('dark-mode') ? '#f8f9fa' : '#212529'
          },
          grid: {
            color: document.body.classList.contains('dark-mode') ? '#4a5568' : '#e9ecef'
          }
        },
        y: {
          beginAtZero: true,
          ticks: {
            callback: val => formatNumber(val),
            color: document.body.classList.contains('dark-mode') ? '#f8f9fa' : '#212529'
          },
          grid: {
            color: document.body.classList.contains('dark-mode') ? '#4a5568' : '#e9ecef'
          }
        }
      }
    }
  });
}

// Load country data
async function loadCountryData() {
  const data = await fetchData('/api/countries');
  if (data && !data.error && Array.isArray(data)) {
    elements.countryLoading.style.display = 'none';
    elements.countryTableContainer.style.display = 'block';

    // Populate table
    const topCountries = data.slice(0, 20);
    elements.countryTableBody.innerHTML = topCountries.map(country => `
      <tr>
        <td>
          <div class="d-flex align-items-center">
            <img src="${country.countryInfo?.flag || ''}" class="me-2" width="24" alt="${country.country} flag">
            ${country.country}
          </div>
        </td>
        <td>${formatNumber(country.cases)}</td>
        <td>${formatNumber(country.active)}</td>
        <td>${formatNumber(country.recovered)}</td>
        <td>${formatNumber(country.deaths)}</td>
      </tr>
    `).join('');

    // Create chart
    if (countryChart) countryChart.destroy();
    const ctx = document.getElementById('countryChart').getContext('2d');
    countryChart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: topCountries.slice(0, 10).map(c => c.country),
        datasets: [{
          label: 'Confirmed Cases',
          data: topCountries.slice(0, 10).map(c => c.cases),
          backgroundColor: 'rgba(220, 53, 69, 0.7)'
        }]
      },
      options: {
        responsive: true,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: function (context) {
                return `${context.dataset.label}: ${formatNumber(context.raw)}`;
              }
            }
          }
        },
        scales: {
          x: {
            ticks: {
              color: document.body.classList.contains('dark-mode') ? '#f8f9fa' : '#212529'
            },
            grid: {
              color: document.body.classList.contains('dark-mode') ? '#4a5568' : '#e9ecef'
            }
          },
          y: {
            beginAtZero: true,
            ticks: {
              callback: function (value) {
                return formatNumber(value);
              },
              color: document.body.classList.contains('dark-mode') ? '#f8f9fa' : '#212529'
            },
            grid: {
              color: document.body.classList.contains('dark-mode') ? '#4a5568' : '#e9ecef'
            }
          }
        }
      }
    });
    return true;
  }
  return false;
}

// Load India data
async function loadIndiaData() {
  const india = await fetchData('/api/india');
  const statesData = await fetchData('/api/india/states');

  if (india && !india.error) {
    elements.indiaLoading.style.display = 'none';
    elements.indiaStats.style.display = 'block';

    // Update summary cards
    animateNumber(elements.indiaCases, india.cases);
    animateNumber(elements.indiaActive, india.active);
    animateNumber(elements.indiaRecovered, india.recovered);
    animateNumber(elements.indiaDeaths, india.deaths);
    elements.indiaTodayCases.textContent = `+${formatNumber(india.todayCases)} today`;
    elements.indiaRecoveryRate.textContent = `${calculatePercentage(india.recovered, india.cases)}% recovery rate`;
    elements.indiaDeathRate.textContent = `${calculatePercentage(india.deaths, india.cases)}% fatality rate`;

    // Populate state table
    if (statesData && !statesData.error && Array.isArray(statesData)) {
      elements.stateTableBody.innerHTML = statesData
        .sort((a, b) => b.cases - a.cases)
        .slice(0, 15)
        .map(state => `
          <tr onclick="loadDistricts('${state.state}')" style="cursor: pointer;">
            <td class="fw-semibold">${state.state}</td>
            <td>${formatNumber(state.cases)}</td>
            <td>${formatNumber(state.active)}</td>
            <td>${formatNumber(state.recovered)}</td>
            <td>${formatNumber(state.deaths)}</td>
          </tr>
        `).join('');

      // Create chart
      if (stateChart) stateChart.destroy();
      const ctx = document.getElementById('stateChart').getContext('2d');
      stateChart = new Chart(ctx, {
        type: 'bar',
        data: {
          labels: statesData.slice(0, 10).map(s => s.state),
          datasets: [{
            label: 'Confirmed Cases',
            data: statesData.slice(0, 10).map(s => s.cases),
            backgroundColor: 'rgba(13, 110, 253, 0.7)'
          }]
        },
        options: {
          responsive: true,
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: function (context) {
                  return `${context.dataset.label}: ${formatNumber(context.raw)}`;
                }
              }
            }
          },
          scales: {
            x: {
              ticks: {
                color: document.body.classList.contains('dark-mode') ? '#f8f9fa' : '#212529'
              },
              grid: {
                color: document.body.classList.contains('dark-mode') ? '#4a5568' : '#e9ecef'
              }
            },
            y: {
              beginAtZero: true,
              ticks: {
                callback: function (value) {
                  return formatNumber(value);
                },
                color: document.body.classList.contains('dark-mode') ? '#f8f9fa' : '#212529'
              },
              grid: {
                color: document.body.classList.contains('dark-mode') ? '#4a5568' : '#e9ecef'
              }
            }
          }
        }
      });
    }

    return true;
  }

  return false;
}

// Load district data
window.loadDistricts = async function (state) {
  const data = await fetchData(`/api/india/states/${encodeURIComponent(state)}`);
  if (data && !data.error && Array.isArray(data)) {
    elements.districtTitle.textContent = `Districts of ${state}`;

    // Populate district table
    elements.districtTableBody.innerHTML = data.map(district => `
      <tr>
        <td class="fw-semibold">${district.district}</td>
        <td>${formatNumber(district.confirmed)}</td>
        <td>${formatNumber(district.active)}</td>
        <td>${formatNumber(district.recovered)}</td>
        <td>${formatNumber(district.deceased)}</td>
      </tr>
    `).join('');

    // Show district section
    elements.districtSection.style.display = 'block';
    elements.districtSection.scrollIntoView({ behavior: 'smooth' });
  } else if (data && data.error) {
    alert(`Error loading district data: ${data.error}`);
  }
};

// Initialize the dashboard
async function initDashboard() {
  try {
    const [globalLoaded, vaccinationLoaded, trendLoaded, countriesLoaded, indiaLoaded] = await Promise.all([
      loadGlobalData(),
      loadVaccinationData(),
      loadTrendData(),
      loadCountryData(),
      loadIndiaData()
    ]);

    if (!globalLoaded || !countriesLoaded || !indiaLoaded || !vaccinationLoaded || !trendLoaded) {
      elements.lastUpdated.textContent = "Failed to load some data. Please refresh the page.";
    }
  } catch (error) {
    console.error('Dashboard initialization error:', error);
    elements.lastUpdated.textContent = "Failed to load data. Please try again later.";
  }
}

// Start the dashboard
document.addEventListener('DOMContentLoaded', initDashboard);