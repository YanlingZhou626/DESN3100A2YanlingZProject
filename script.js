// ═══════════════════════════════════════════════════════════════════════════
// chart 1 — bubble chart
// ═══════════════════════════════════════════════════════════════════════════
// all the decade list i need for the slider
var DECADES = ['1970s', '1980s', '1990s', '2000s', '2010s', '2020s'];

// gender discrimination laws status - 0 = unprotected , 1 = protected
var STATUSES = [0, 1];

// colours for each status
var COLORS = {
  0: '#ec7e6d',
  1: '#0b4b4b',
};

// labels for each status, used in the legend and tooltip
var NAMES = {
  0: 'No Legal Protection',
  1: 'Protected by Law',
};

// get the width of the chart div, fallback to 1200 if it returns 0
var W = document.getElementById('bubble-chart').clientWidth || 1200;
var H = 800;


// some csv rows have a blank Entity column
// this function fills them in by carrying the last country name forward
function fillEntities(data) {
  var currentEntity = '';

  for (var i = 0; i < data.length; i++) {
    var row = data[i];

    if (row.Entity && row.Entity.trim() !== '') {
      currentEntity = row.Entity.trim();
    }

    row.Entity     = currentEntity;
    row.Population = +String(row.Population).replace(/,/g, '');  // remove commas then convert to number
    row.Protected  = +row.Protected;  // convert "0" or "1" string to actual number
  }

  return data;
}


// this makes a scale so i can convert population into a circle radius
// sqrt scale means china isnt like 1000x bigger than a small country visually
function buildRadiusScale(data) {
  var maxPop = d3.max(data, function(d) {
    return d.Population;
  });

  return d3.scaleSqrt()
    .domain([0, maxPop])
    .range([5, 43]);  // smallest bubble = 5px radius, biggest = 43px
}


// this runs a physics simulation so the bubbles dont overlap each other
// i learned about d3 force simulation from a youtube tutorial
function simulateDecade(decadeData, rPx, CX, CY) {

  // turn each country row into a node object with x/y/radius etc.
  var nodes = [];
  for (var i = 0; i < decadeData.length; i++) {
    var d = decadeData[i];
    nodes.push({
      entity: d.Entity,
      population: d.Population,
      protected: d.Protected,
      r: rPx(d.Population),
      tx: CX[d.Protected],  // target x depends on which side it belongs to
      ty: CY, // target y is always the vertical centre
    });
  }

  // keep the two groups on their own side of the dotted divider
  function forceSideBounds() {
    for (var i = 0; i < nodes.length; i++) {
      var d = nodes[i];
      var padding = 14;
      var gap = 42;
      var minX = d.r + padding;
      var maxX = W - d.r - padding;

      if (d.protected === 0) {
        maxX = (W/2) - gap - d.r;
      } else {
        minX = (W/2) + gap + d.r;
      }

      if (d.x < minX) {
        d.x = minX;
        d.vx = 0;
      }

      if (d.x > maxX) {
        d.x = maxX;
        d.vx = 0;
      }
    }
  }

  // set up the simulation with three forces
  var sim = d3.forceSimulation(nodes)
    .force('x', d3.forceX(function(d) { return d.tx; }).strength(0.8))  // pulls bubbles toward their target column
    .force('y', d3.forceY(CY).strength(5))                              // pulls bubbles toward vertical centre
    .force('collide', d3.forceCollide(function(d) { return d.r + 2; }).strength(5))  // stops bubbles overlapping
    .stop();  // this means it wont run automatically, i call tick() manually below

  // run 800 steps of the simulation
  // not sure why 800 specifically but it seems to settle nicely
  for (var t = 0; t < 800; t++) {
    sim.tick();
    forceSideBounds();
  }

  return nodes;
}


// run the simulation for every decade and save the results
// i do this upfront so the animation is smooth later
function buildSettledPositions(data, rPx, CX, CY) {
  var settled = {};

  for (var i = 0; i < DECADES.length; i++) {
    var decade = DECADES[i];
    var decadeData = data.filter(function(d) { return d.Decade === decade; });
    settled[decade] = simulateDecade(decadeData, rPx, CX, CY);
  }

  return settled;
}


// update the country count card
function updateStats(decade, data) {
  var rows = data.filter(function(d) {return d.Decade === decade;});
  var protCount = rows.filter(function(d) {return d.Protected === 1;}).length;
  var unprotCount = rows.filter(function(d) {return d.Protected === 0;}).length;

  document.getElementById('count-protected').textContent = protCount;
  document.getElementById('count-unprotected').textContent = unprotCount;
}


// build the two plotly traces (one for each status) from the first decade
function buildTraces(settled) {
  var firstNodes = settled[DECADES[0]];
  var traces = [];

  for (var s = 0; s < STATUSES.length; s++) {
    var status = STATUSES[s];

    // filter nodes for this status
    var nodes = firstNodes.filter(function(n) { return n.protected === status; });

    // pull out the x, y, size arrays that plotly needs
    var xCoords = [];
    var yCoords = [];
    var sizes = [];
    var labels = [];
    var popValues = [];

    for (var i = 0; i < nodes.length; i++) {
      xCoords.push(nodes[i].x);
      yCoords.push(nodes[i].y);
      sizes.push(nodes[i].r * 2);    // multiply by 2 because plotly uses diameter not radius
      labels.push(nodes[i].entity);
      popValues.push(nodes[i].population);
    }

    traces.push({
      name: NAMES[status],
      x: xCoords,
      y: yCoords,
      text: labels,
      customdata: popValues,
      mode: 'markers',
      marker: {
        size: sizes,
        sizemode: 'diameter',
        color: COLORS[status],
        line: {width: 0.5}
      },
      hoverinfo: 'none',   // i have my own one - a custom tooltip, so i dont want plotlys default one
    });
  }

  return traces;
}


// build one frame per decade so plotly can animate between them
function buildFrames(settled) {
  var frames = [];

  for (var f = 0; f < DECADES.length; f++) {
    var decade = DECADES[f];
    var frameData = [];

    for (var s = 0; s < STATUSES.length; s++) {
      var status = STATUSES[s];
      var nodes  = settled[decade].filter(function(n) {return n.protected === status;});

      var xCoords = [];
      var yCoords = [];
      var sizes = [];
      var labels = [];
      var popValues = [];

      for (var i = 0; i < nodes.length; i++) {
        xCoords.push(nodes[i].x);
        yCoords.push(nodes[i].y);
        sizes.push(nodes[i].r * 2);
        labels.push(nodes[i].entity);
        popValues.push(nodes[i].population);
      }

      frameData.push({
        x: xCoords,
        y: yCoords,
        text: labels,
        customdata: popValues,
        marker:{size: sizes},
      });
    }

    frames.push({
      name: decade,
      data: frameData,
    });
  }

  return frames;
}


// build the slider steps, one per decade
function buildSliderSteps() {
  var steps = [];

  for (var i = 0; i < DECADES.length; i++) {
    var decade = DECADES[i];

    steps.push({
      method: 'animate',
      label: decade,
      args: [
        [decade],
        {
          mode: 'immediate',
          transition: { duration: 500 },
          frame: { duration: 500, redraw: false },
        }
      ],
    });
  }

  return steps;
}


// build the full plotly layout config
function buildLayout(sliderSteps) {
  return {
    paper_bgcolor: '#f4efe5',
    plot_bgcolor:  '#f4efe5',
    font: {color: '#2a2a2a', family: 'DM Sans, system-ui, sans-serif'},

    // hide the axes since this isnt a normal x/y chart
    xaxis: {range: [0, W], visible: false, fixedrange: true},
    yaxis: {range: [0, H], visible: false, fixedrange: true},

    showlegend: false,

    // the dotted line down the middle separating the two groups
    shapes: [
      {
        type: 'line',
        x0: W/2,
        x1: W/2,
        xref: 'x',
        y0: 20,
        y1: H - 30,
        yref: 'y',
        line: {color: '#2a2a38', width: 1, dash: 'dot'},
      }
    ],

    // column labels at the top of each group
    annotations: [
      {
        x: W * 0.27,
        y: H - 10,
        xref: 'x',
        yref: 'y',
        text: '✗ NO LEGAL PROTECTION',
        showarrow: false,
        font: { size: 20, color: '#ec7e6c', family: 'DM Sans, system-ui, sans-serif' },
        xanchor: 'center',
      },
      {
        x: W * 0.73,
        y: H - 10,
        xref: 'x',
        yref: 'y',
        text: '✓ PROTECTED BY LAW',
        showarrow: false,
        font: { size: 20, color: '#0b4b4b', family: 'DM Sans, system-ui, sans-serif' },
        xanchor: 'center',
      },
    ],

    hovermode: 'closest',
    margin:{ t: 130, b: 120, l: 0, r: 0 },

    // play and pause buttons
    updatemenus: [
      {
        x: 0,
        y: 0,
        xanchor:'left',
        yanchor:'top',
        type: 'buttons',
        direction: 'left',
        showactive: false,
        pad: {t:85, r:10},
        buttons:[
          {
            label: '▶  Play',
            method: 'animate',
            args: [null,
              {
                mode:'immediate',
                fromcurrent: true,
                transition: { duration: 500 },
                frame:      { duration: 800, redraw: false},
              }
            ]
          },
          {
            label: '⏸  Pause',
            method: 'animate',
            args: [[null],
              {
                mode:'immediate',
                transition: { duration: 0 },
                frame: { duration: 0, redraw:false },
              }
            ]
          },
        ],
      }
    ],

    // the timeline slider at the bottom
    sliders: [
      {
        pad: {l:160, r:20, t: 55, b:20},
        currentvalue: {
          visible: true,
          prefix: 'Decade:',
          xanchor: 'right',
          font: { size: 18, color: '#3bbfbf'},
        },
        steps: sliderSteps,
      }
    ],

  };
}


// custom tooltip
function attachCustomTooltip(chartId) {
  var tip = document.getElementById('custom-tooltip');
  var chartEl = document.getElementById(chartId);

  // show the tooltip when hovering a bubble
  chartEl.on('plotly_hover', function(eventData) {
    var pt = eventData.points[0];
    var country = pt.text;
    var pop = pt.customdata.toLocaleString();  // adds commas to big numbers
    var isProtected = pt.data.name === 'Protected by Law';

    tip.querySelector('.tip-country').textContent = country;
    tip.querySelector('.tip-pop').textContent = 'Population: ' + pop;

    var badge = tip.querySelector('.tip-badge');
    badge.textContent = isProtected ? '✓ Protected' : '✗ No Protection';
    badge.className = 'tip-badge ' + (isProtected ? 'yes' : 'no');

    tip.style.display = 'block';
  });

  // hide it when mouse leaves
  chartEl.on('plotly_unhover', function() {
    tip.style.display = 'none';
  });

  // move the tooltip to follow the mouse
  chartEl.addEventListener('mousemove', function(move) {
    var offset = 18;
    var left = move.clientX + offset;
    var top = move.clientY + offset;

    // if it would go off screen on the right, flip it to the left side instead
    if (left + 220 > window.innerWidth) {
      left = move.clientX - 220 - offset;
    }

    // same for the bottom of the screen
    if (top + 120 > window.innerHeight) {
      top = move.clientY - 120 - offset;
    }

    tip.style.left = left + 'px';
    tip.style.top  = top  + 'px';
  });
}


// load the csv then build and draw everything
d3.csv('bubble_chart_data.csv').then(
  function(rawData) {
    var data = fillEntities(rawData);
    var rPx = buildRadiusScale(data);

    // left column = unprotected (25% from left), right column = protected (75% from left)
    var CX = { 0: W * 0.25, 1: W * 0.75 };
    var CY = H * 0.48;

    var settled = buildSettledPositions(data, rPx, CX, CY);
    var traces = buildTraces(settled);
    var frames = buildFrames(settled);
    var sliderSteps = buildSliderSteps();
    var layout = buildLayout(sliderSteps);

    // show the counts for the first decade straight away
    updateStats(DECADES[0], data);
    
    Plotly.newPlot('bubble-chart', traces, layout, { displayModeBar: false }).then(
      function() {
        Plotly.addFrames('bubble-chart', frames);
        attachCustomTooltip('bubble-chart');
        
        // update the count card whenever the slider is dragged
        document.getElementById('bubble-chart').on('plotly_sliderchange', function(e) {
          updateStats(e.step.label, data);
        });

        // also update it during the animation
        document.getElementById('bubble-chart').on('plotly_animatingframe', function(e) {
          if (e.frame && e.frame.name) {
            updateStats(e.frame.name, data);
          }
        });

    });

});


// ═══════════════════════════════════════════════════════════════════════════
// chart 2 — layered area chart
// ═══════════════════════════════════════════════════════════════════════════

var AREA_COLOR_MALE   = '#0b4b4b';
var AREA_COLOR_FEMALE = '#ec7e6d';


// parse the CSV: strip % signs, skip the Grand Total row
function parseAreaData(rawData) {
  var parsed = [];
  for (var i = 0; i < rawData.length; i++) {
    var row = rawData[i];
    if (row.Year === 'Grand Total') continue;
    parsed.push({
      year: +row.Year,
      maleRate: parseFloat(row.Male_labour_rate),
      femaleRate: parseFloat(row.Female_labour_rate),
    });
  }
  parsed.sort(function(a, b) { return a.year - b.year; });
  return parsed;
}


// add noise to the boundary so the line looks wavy
function addWavyBoundary(data) {
  // seeded pseudo-random so the wave is consistent every load
  var seed = 42;
  function seededRand() {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  }

  // pre-generate a noise value per original data point
  var noisePerPoint = data.map(function() {
    return (seededRand() - 0.5) * 28; 
  });

  // interpolate between years with 8 sub-steps, smoothing the noise via linear blend
  var denseYears = [];
  var denseFemale = [];
  var denseMale = [];

  for (var i = 0; i < data.length - 1; i++) {
    var steps = 8;
    for (var s = 0; s < steps; s++) {
      var t = s / steps;
      var year = data[i].year + t * (data[i + 1].year - data[i].year);
      var noise = noisePerPoint[i] * (1 - t) + noisePerPoint[i + 1] * t;
      var female = data[i].femaleRate + t * (data[i + 1].femaleRate - data[i].femaleRate) + noise;
      var male = 100 - female;   // always sums to 100

      denseYears.push(+year.toFixed(3));
      denseFemale.push(+female.toFixed(3));
      denseMale.push(+male.toFixed(3));
    }
  }

  // push the last point exactly
  var last = data[data.length - 1];
  denseYears.push(last.year);
  denseFemale.push(last.femaleRate);
  denseMale.push(last.maleRate);

  return { years: denseYears, femaleRates: denseFemale, maleRates: denseMale };
}


function buildAreaTraces(data) {
  // get the dense wavy arrays
  var wavy = addWavyBoundary(data);

  // FEMALE — bottom band
  var femaleTrace = {
    name: 'Women',
    x: wavy.years,
    y: wavy.femaleRates,
    mode: 'none',
    type: 'scatter',
    stackgroup: 'labour',
    groupnorm: 'percent',       // normalises so both bands always fill 0–100%
    fillcolor: AREA_COLOR_FEMALE,
    hoverinfo: 'none',
  };

  // MALE — top band, stacks automatically above female
  var maleTrace = {
    name: 'Men',
    x: wavy.years,
    y: wavy.maleRates,
    mode: 'none',
    type: 'scatter',
    stackgroup: 'labour',
    groupnorm: 'percent',
    fillcolor: AREA_COLOR_MALE,
    hoverinfo: 'none',
  };

  return [femaleTrace, maleTrace];
}


function buildAreaLayout() {
  return {
    paper_bgcolor:'#f4efe5',
    plot_bgcolor: '#f4efe5',
    font: {color:'#2a2a2a', family:'DM Sans, system-ui, sans-serif'},

    xaxis: {
      tickfont:{ size: 15, color: '#767676'},
      showgrid: false,
      zeroline: false,
      linecolor: '#ddd8cf',
      tickformat: 'd',
      ticklen: 8,      //length of the tick mark line
      tickpad: 10,  //gap between tick mark and the label
      showspikes: true, //change hove line default status
      spikemode: 'across',    // line goes full height of chart
      spikethickness: 0.1,
      spikecolor: 'rgb(255, 255, 255)',
      spikedash: 'solid',
    },

    yaxis: {
      range: [0, 100],
      ticksuffix: '%',
      tickfont: { size: 15, color: '#767676', family: 'DM Sans, system-ui, sans-serif' },
      gridcolor: 'rgba(0,0,0,0.07)',
      zeroline: false,
      automargin: true, // this required for standoff to take effect
      title: {
        text: 'Share of Global Labour Force',
        font: { size: 20, color: '#767676' },
        standoff: 15,   // a standoff property in Plotly that pushes it away from the axis independently.
      },
      ticklen: 8,
      tickpad: 10
    },

    // 50% dashed equality line
    shapes: [{
      type: 'line',
      x0: 0, x1: 1, xref: 'paper',
      y0: 50, y1: 50, yref: 'y',
      line: { color: 'rgba(255,255,255,0.7)', width:1, dash: 'dash' },
    }],

    annotations: [
      {
        x: 0.5, xref: 'paper',
        y: 51.5, yref: 'y',
        text: 'GENDER EQUALITY (50%)',
        showarrow: false,
        font: {size:15, color: 'rgba(255,255,255,0.75)', family:'DM Sans, system-ui, sans-serif'},
        xanchor: 'center',
      },
      {
        x: 0.96, xref: 'paper',
        y: 75, yref: 'y',
        text: 'MEN',
        showarrow: false,
        font: { size:30, color: 'rgba(255,255,255,0.55)', family:'DM Sans, system-ui, sans-serif'},
        xanchor: 'right',
      },
      {
        x: 0.96, xref: 'paper',
        y: 18, yref: 'y',
        text: 'WOMEN',
        showarrow: false,
        font: { size:30, color: 'rgba(255,255,255,0.55)', family:'DM Sans, system-ui, sans-serif'},
        xanchor: 'right',
      },
    ],

    showlegend: false,
    hovermode:'x unified',
    margin:{t:20, b: 60, l: 60, r: 40}
  };
}


function attachAreaTooltip(data) {
  var tip = document.getElementById('area-tooltip');
  var chartEl = document.getElementById('layered-chart');

  document.getElementById('dot-female').style.background = AREA_COLOR_FEMALE;
  document.getElementById('dot-male').style.background   = AREA_COLOR_MALE;

  // lookup by year for tooltip values (use original clean data, not wavy)
  var byYear = {};
  data.forEach(function(d) { byYear[d.year] = d; });

  chartEl.on('plotly_hover', function(eventData) {
    var rawYear = eventData.points[0].x;
    var year = Math.round(rawYear);   // snap to nearest real year
    var row = byYear[year];
    if (!row) return;
    tip.querySelector('.area-tip-year').textContent = year;
    document.getElementById('val-female').textContent = row.femaleRate.toFixed(1) + '%';
    document.getElementById('val-male').textContent = row.maleRate.toFixed(1) + '%';
    tip.style.display = 'block';
  });

  chartEl.on('plotly_unhover', function() {
    tip.style.display = 'none';
  });

  chartEl.addEventListener('mousemove', function(e) {
    var offset = 18;
    var left = e.clientX + offset;
    var top  = e.clientY + offset;
    if (left + 200 > window.innerWidth)  left = e.clientX - 200 - offset;
    if (top  + 110 > window.innerHeight) top  = e.clientY - 110 - offset;
    tip.style.left = left + 'px';
    tip.style.top  = top  + 'px';
  });
}


d3.csv('layer_area_chart_data.csv').then(
  function(rawData) {
    var data = parseAreaData(rawData);
    var traces = buildAreaTraces(data);
    var layout = buildAreaLayout();
    
    Plotly.newPlot('layered-chart', traces, layout, { displayModeBar: false }).then(
      function() {
        attachAreaTooltip(data);
    });
});

// ═══════════════════════════════════════════════════════════════════════════
// chart 3 — diverging bar chart
// ═══════════════════════════════════════════════════════════════════════════

var DIV_COLOR_FEMALE = '#ec7e6d';
var DIV_COLOR_MALE = '#0b4b4b';

function parseDivergingData(rawData) {
  return rawData.map(function(row) {
    return {
      factor: row.factor,
      femalePercent: parseFloat(row.female_precent),
      malePercent: parseFloat(row.male_precent),
    };
  });
}

function buildDivergingTraces(data) {
  // female bars go left, male bars go right
  var labels = data.map(function(d) { return d.factor; });
  var femaleVals = data.map(function(d) { return -d.femalePercent; });  // negative = left
  var maleVals = data.map(function(d) { return d.malePercent; });
  var femaleText = data.map(function(d) { return d.femalePercent.toFixed(0.3) + '%'; });
  var maleText = data.map(function(d) { return d.malePercent.toFixed(0.3) + '%'; });

  var femaleTrace = {
    name: 'Women',
    type: 'bar',
    orientation:'h',
    x: femaleVals,
    y: labels,
    text: femaleText,
    textposition: 'outside',
    insidetextanchor: 'middle',
    textfont: {size: 13, color: '#ffffff', family: 'DM Sans, system-ui, sans-serif'},
    outsidetextfont: {size: 13, color: DIV_COLOR_FEMALE, family: 'DM Sans, system-ui, sans-serif'},
    constraintext: 'none',
    cliponaxis: false,
    marker: {color: DIV_COLOR_FEMALE},
    hoverinfo: 'none',
    width: 0.5,
  };

  var maleTrace = {
    name:'Men',
    type:'bar',
    orientation: 'h',
    x: maleVals,
    y: labels,
    text: maleText,
    textposition: 'outside',
    insidetextanchor: 'middle',
    textfont: {size: 13, color: '#ffffff', family: 'DM Sans, system-ui, sans-serif'},
    outsidetextfont: {size: 13, color: DIV_COLOR_MALE, family: 'DM Sans, system-ui, sans-serif' },
    constraintext: 'none',
    cliponaxis: false,
    marker: { color: DIV_COLOR_MALE },
    hoverinfo: 'none',
    width: 0.5,
  };

  return [femaleTrace, maleTrace];
}

function buildDivergingLayout() {
  return {
    paper_bgcolor: '#f4efe5',
    plot_bgcolor:  '#f4efe5',
    font: { color: '#2a2a2a', family: 'DM Sans, system-ui, sans-serif' },
    barmode: 'relative',
    showlegend: false,

    xaxis: {
      range: [-115, 115],
      tickvals: [-100, -75, -50, -25, 0, 25, 50, 75, 100],
      ticktext: ['100%', '75%', '50%', '25%', '0%', '25%', '50%', '75%', '100%'],
      tickfont: { size: 13, color: '#767676' },
      showgrid: true,
      gridcolor: 'rgba(0,0,0,0.07)',
      zeroline: true,
      zerolinecolor: 'rgba(0,0,0,0.2)',
      zerolinewidth: 2,
      ticklen: 5,
      tickpad: 8,
      automargin: true
    },

    yaxis: {
      automargin: true,
      tickfont: { size: 13, color: '#2a2a2a', family: 'DM Sans, system-ui, sans-serif' },
      ticklen: 0,
      tickpad: 12,
    },

    // centre line label
   annotations:[
  {
    x:-12.5, xref: 'x',
    y: 1.06, yref: 'paper',
    text: '← WOMEN',
    showarrow: false,
    font: {size:18, color: '#ec7e6d', family: 'DM Sans, system-ui, sans-serif', weight:1000},
    xanchor: 'center',
  },
  {
    x: 10.5, xref: 'x',
    y: 1.06, yref: 'paper',
    text: 'MEN →',
    showarrow: false,
    font: {size:18, color: '#0b4b4b', family: 'DM Sans, system-ui, sans-serif', weight:1000},
    xanchor: 'center',
  }],
  
  hovermode: 'closest',
  margin: {t: 40, b: 50, l: 10, r: 30 },
  };
}

d3.csv('diverging_bar_chart_data.csv').then(function(rawData) {
  var data   = parseDivergingData(rawData);
  var traces = buildDivergingTraces(data);
  var layout = buildDivergingLayout();

  Plotly.newPlot('diverging-chart', traces, layout, { displayModeBar: false });
});