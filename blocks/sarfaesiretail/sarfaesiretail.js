import { targetObject } from '../../scripts/scripts.js';
import { CFApiCall, fetchAPI } from '../../scripts/common.js';

export default async function decorate(block) {
  const cfURL = block.textContent.trim();
  const cfRepsonse = await CFApiCall(cfURL);
  const repsonseData = cfRepsonse.data;
  let respLength = 0;
  repsonseData.length < 60 ? respLength = repsonseData.length : respLength = 60;
  if (targetObject.isTab || targetObject.isMobile) {
    makeTable(block, repsonseData, 20)
  }
  else {
    makeTable(block, repsonseData, respLength)
  }
  // block.addEventListener("scroll",() => makeTable(block, repsonseData))
  let onceScroll = false;

  window.onscroll = () => {
      if (!onceScroll) {
          makeTable(block, repsonseData);  
          onceScroll = true;  
      }
  };
}

function makeTable(block, repsonseData, count) {
  let headLi = ''
  let rowLi = ''
  let key = [];
  repsonseData.slice(0, count).forEach(function (eachData, index) {
    if (!index) {
      key = getFilterTableCell(eachData);
      headLi = createHead(key);
    }
    rowLi += createRow(eachData, key)
  })
  block.innerHTML = `<table> ${headLi + rowLi} <table>`;
}

// Gold loan sheet: the newspaper name column is linked using the link column shown here.
// The link columns themselves are hidden from the table.
// Sheets without these columns (e.g. the e-auction sheet) are not affected.
const LINK_COLUMNS = {
  'Name of Newspaper (Ver.)': 'Hyperlink for Publication (Vernacular)',
  'Name of Newspaper (Eng.)': 'Hyperlink for Publication (English)',
};

// Gold loan sheet: long address columns get a "wide-column" class.
// The CSS gives them a minimum width on phones so the text does not wrap one word per line.
// The e-auction sheet has a column called just "Address", so it is not affected.
const WIDE_COLUMNS = ['Branch Address', 'District Address'];

function columnClass(column) {
  return WIDE_COLUMNS.includes(column) ? ' class="wide-column"' : '';
}

function createRow(data, key) {
  const td = key.map(function (key) {
    var value = data[key]
    if (data[key + " URL"]) {
      return `<td${columnClass(key)}><a target="_blank" href="${data[key + " URL"]}">${value}</a></td>`;
    }
    // Newspaper name with a link column: show the name as a link (plain text if the link is empty)
    const link = String(data[LINK_COLUMNS[key]] || '').trim();
    if (link) {
      return `<td${columnClass(key)}><a target="_blank" rel="noopener" href="${link}">${value}</a></td>`;
    }
    return `<td${columnClass(key)}>${value}</td>`;
  })
  return `<tr>${td.join('')}</tr>`
}

function createHead(data) {
  return `
            <tr>
                ${(data).map((header) => `<th${columnClass(header)}>${header}</th>`).join('')}
            </tr>
        `;
}

function getFilterTableCell(data) {
  const columns = Object.keys(data);
  // A link column is hidden only when its newspaper name column is in the sheet
  const hiddenLinkColumns = Object.keys(LINK_COLUMNS)
    .filter((nameColumn) => columns.includes(nameColumn))
    .map((nameColumn) => LINK_COLUMNS[nameColumn]);
  return columns.filter((key) => (!key.includes("URL") || columns.includes(key + " URL")) && !hiddenLinkColumns.includes(key))
}