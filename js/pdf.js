/**
 * Generador de Reportes PDF Completos — Obra Bañadores — Salta
 * - Exportar a PDF desde Estadísticas con TODOS los datos y gráficos visuales:
 *   1) Resumen KPI + Inventario actual
 *   2) Gráfico visual de barras de las 6 prendas (%)
 *   3) Gráfico visual de Género (Hombre / Mujer / Otros)
 *   4) Gráfico visual de Rangos de Edad (+18)
 *   5) Planilla detallada por persona
 * - Exportar Padrón completo en PDF desde la pestaña Padrón
 */
window.RoperiaPDF = (() => {
  const NAVY = [39, 53, 118];
  const RED = [213, 53, 44];
  const LIGHT = [238, 241, 250];
  const TEXT = [55, 65, 81];

  const BAR_COLORS = {
    remeras: [59, 111, 216],
    pantalones: [91, 99, 198],
    abrigo: [201, 74, 67],
    medias: [45, 143, 111],
    ropa_interior: [130, 92, 189],
    zapatillas: [217, 119, 54]
  };

  function formatDateAR(isoDate) {
    if (!isoDate) return '—';
    const [y, m, d] = isoDate.split('-');
    return `${d}/${m}/${y}`;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function getAgeBucket(age) {
    if (age === '' || age === null || age === undefined || isNaN(Number(age))) return 'Sin dato';
    const n = Number(age);
    if (n <= 30) return '18 a 30 años';
    if (n <= 45) return '31 a 45 años';
    if (n <= 60) return '46 a 60 años';
    return 'Mayores (+60)';
  }

  function computeSummary(deliveries, beneficiaryMap = null) {
    const totals = { remeras: 0, pantalones: 0, abrigo: 0, medias: 0, ropa_interior: 0, zapatillas: 0 };
    const peopleSet = new Set();
    const genderCounts = { Hombre: 0, Mujer: 0, Otros: 0 };
    const ageBuckets = {
      '18 a 30 años': 0,
      '31 a 45 años': 0,
      '46 a 60 años': 0,
      'Mayores (+60)': 0,
      'Sin dato': 0
    };
    let totalGarments = 0;

    for (const d of deliveries) {
      peopleSet.add(d.beneficiary_id);
      for (const k of Object.keys(totals)) {
        const val = Number(d[k]) || 0;
        totals[k] += val;
        totalGarments += val;
      }
    }

    if (beneficiaryMap) {
      for (const pid of peopleSet) {
        const p = beneficiaryMap.get(pid);
        if (!p) continue;
        if (p.gender === 'Mujer') genderCounts.Mujer += 1;
        else if (p.gender === 'Otros') genderCounts.Otros += 1;
        else genderCounts.Hombre += 1;
        const b = getAgeBucket(p.age);
        ageBuckets[b] = (ageBuckets[b] || 0) + 1;
      }
    }

    return {
      totals,
      totalGarments,
      totalDeliveries: deliveries.length,
      uniquePeople: peopleSet.size,
      genderCounts,
      ageBuckets
    };
  }

  function buildPrintableHTML({ title, periodLabel, deliveries, beneficiaryMap, generatedBy }) {
    const stats = computeSummary(deliveries, beneficiaryMap);
    const nowStr = new Date().toLocaleString('es-AR');

    const rowsHtml = deliveries.length
      ? deliveries.map((d) => {
          const p = beneficiaryMap.get(d.beneficiary_id);
          const name = p ? p.full_name : 'Persona eliminada';
          const gender = p ? p.gender : '—';
          const age = p && p.age !== '' ? p.age : '—';
          const rowSum = (d.remeras || 0) + (d.pantalones || 0) + (d.abrigo || 0) + (d.medias || 0) + (d.ropa_interior || 0) + (d.zapatillas || 0);
          return `<tr>
            <td>${formatDateAR(d.delivery_date)}</td>
            <td class="left"><strong>${escapeHtml(name)}</strong></td>
            <td>${escapeHtml(gender)}</td>
            <td>${escapeHtml(age)}</td>
            <td>${d.remeras || 0}</td>
            <td>${d.pantalones || 0}</td>
            <td>${d.abrigo || 0}</td>
            <td>${d.medias || 0}</td>
            <td>${d.ropa_interior || 0}</td>
            <td>${d.zapatillas || 0}</td>
            <td><strong>${rowSum}</strong></td>
            <td class="left">${escapeHtml(d.volunteer_name || '—')}</td>
          </tr>`;
        }).join('')
      : `<tr><td colspan="12">No se registraron entregas en el período seleccionado.</td></tr>`;

    const agesStr = Object.entries(stats.ageBuckets)
      .filter(([, v]) => v > 0)
      .map(([k, v]) => `${k}: <strong>${v}</strong>`)
      .join(' · ') || 'Sin datos de edad';

    return `
      <div class="pr-header">
        <div>
          <div class="pr-title">Obra Bañadores</div>
          <div class="pr-sub">— Salta —</div>
          <div>${escapeHtml(title)} · ${escapeHtml(periodLabel)}</div>
        </div>
        <div style="text-align:right;font-size:11px;color:#555;">
          <div><strong>Emitido:</strong> ${escapeHtml(nowStr)}</div>
          <div><strong>Generado por:</strong> ${escapeHtml(generatedBy || '—')}</div>
          <div><strong>Personas:</strong> ${stats.uniquePeople} (H: ${stats.genderCounts.Hombre} · M: ${stats.genderCounts.Mujer} · O: ${stats.genderCounts.Otros})</div>
          <div><strong>Edades (+18):</strong> ${agesStr}</div>
        </div>
      </div>

      <div class="pr-summary-grid">
        <div class="pr-summary-box"><span>Remeras</span><strong>${stats.totals.remeras}</strong></div>
        <div class="pr-summary-box"><span>Pantalones</span><strong>${stats.totals.pantalones}</strong></div>
        <div class="pr-summary-box"><span>Abrigo</span><strong>${stats.totals.abrigo}</strong></div>
        <div class="pr-summary-box"><span>Medias</span><strong>${stats.totals.medias}</strong></div>
        <div class="pr-summary-box"><span>Ropa Interior</span><strong>${stats.totals.ropa_interior}</strong></div>
        <div class="pr-summary-box"><span>Zapatillas</span><strong>${stats.totals.zapatillas}</strong></div>
      </div>

      <table class="pr-table">
        <thead>
          <tr>
            <th>Fecha</th>
            <th class="left">Apellido y Nombre</th>
            <th>Gén.</th>
            <th>Edad</th>
            <th>Rem.</th>
            <th>Pant.</th>
            <th>Abr.</th>
            <th>Med.</th>
            <th>R.Int</th>
            <th>Zap.</th>
            <th>Tot.</th>
            <th class="left">Voluntario</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
          <tr style="background:#EEF1FA;font-weight:700;">
            <td colspan="4" class="left">TOTALES DEL PERÍODO (${stats.uniquePeople} pers.)</td>
            <td>${stats.totals.remeras}</td>
            <td>${stats.totals.pantalones}</td>
            <td>${stats.totals.abrigo}</td>
            <td>${stats.totals.medias}</td>
            <td>${stats.totals.ropa_interior}</td>
            <td>${stats.totals.zapatillas}</td>
            <td>${stats.totalGarments}</td>
            <td class="left">${stats.totalDeliveries} ent.</td>
          </tr>
        </tbody>
      </table>
    `;
  }

  function openPrintPDF(params) {
    const root = document.getElementById('print-report-root');
    if (!root) return;
    root.innerHTML = buildPrintableHTML(params);
    window.print();
  }

  function downloadPDF(params) {
    const { title, periodLabel, fileSlug, deliveries, beneficiaryMap, stock, generatedBy } = params;

    if (!window.jspdf || !window.jspdf.jsPDF) {
      openPrintPDF(params);
      return { mode: 'print' };
    }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const stats = computeSummary(deliveries, beneficiaryMap);

    // Encabezado Obra Bañadores — Salta
    doc.setFillColor(...NAVY);
    doc.rect(0, 0, pageW, 27, 'F');
    doc.setFillColor(...RED);
    doc.rect(0, 27, pageW, 2, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.text('OBRA BAÑADORES', 14, 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.8);
    doc.text('— Salta —  ·  Estadísticas y Reporte Detallado', 14, 19);

    doc.setFontSize(8.5);
    doc.text(`Emitido: ${new Date().toLocaleString('es-AR')}`, pageW - 14, 12, { align: 'right' });
    doc.text(`Responsable: ${generatedBy || '—'}`, pageW - 14, 19, { align: 'right' });

    // Título y período
    doc.setTextColor(...NAVY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text(title || 'Reporte Estadístico de Entregas', 14, 37);

    doc.setTextColor(...RED);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(periodLabel || '', 14, 42.8);

    // 4 Tarjetas KPI
    const kpiY = 46;
    const kpiW = (pageW - 28 - 9) / 4;
    const kpis = [
      ['Entregas', String(stats.totalDeliveries), NAVY],
      ['Personas', String(stats.uniquePeople), [59, 111, 216]],
      ['H / M / Otros', `${stats.genderCounts.Hombre} / ${stats.genderCounts.Mujer} / ${stats.genderCounts.Otros}`, [91, 99, 198]],
      ['Total Prendas', String(stats.totalGarments), RED]
    ];
    kpis.forEach(([lbl, val, col], idx) => {
      const x = 14 + idx * (kpiW + 3);
      doc.setFillColor(...LIGHT);
      doc.roundedRect(x, kpiY, kpiW, 15, 2, 2, 'F');
      doc.setFillColor(...col);
      doc.rect(x, kpiY, kpiW, 1.5, 'F');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(95, 105, 120);
      doc.text(lbl, x + kpiW / 2, kpiY + 6.2, { align: 'center' });
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(...col);
      doc.text(val, x + kpiW / 2, kpiY + 12.2, { align: 'center' });
    });

    // Gráfico 1: Distribución de Prendas Entregadas (%)
    const items = [
      ['remeras', 'Remeras', stats.totals.remeras],
      ['pantalones', 'Pantalones', stats.totals.pantalones],
      ['abrigo', 'Abrigo', stats.totals.abrigo],
      ['medias', 'Medias', stats.totals.medias],
      ['ropa_interior', 'Ropa Interior', stats.totals.ropa_interior],
      ['zapatillas', 'Zapatillas', stats.totals.zapatillas]
    ];
    const maxItem = Math.max(1, ...items.map((x) => x[2]));
    const chartTop = 67;
    const barMaxW = pageW - 76;

    doc.setTextColor(...NAVY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.3);
    doc.text('Gráfico 1 · Distribución de Prendas Entregadas (%)', 14, chartTop);

    items.forEach(([key, label, count], i) => {
      const y = chartTop + 3.8 + i * 5.8;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...TEXT);
      doc.text(label, 14, y + 3.2);

      doc.setFillColor(238, 241, 247);
      doc.roundedRect(40, y, barMaxW, 4, 1.2, 1.2, 'F');

      if (count > 0) {
        const w = Math.max(2.5, (count / maxItem) * barMaxW);
        doc.setFillColor(...BAR_COLORS[key]);
        doc.roundedRect(40, y, w, 4, 1.2, 1.2, 'F');
      }

      const pct = stats.totalGarments > 0 ? Math.round((count / stats.totalGarments) * 100) : 0;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(...NAVY);
      doc.text(`${count} (${pct}%)`, pageW - 14, y + 3.2, { align: 'right' });
    });

    // Dos columnas de gráficos demográficos lado a lado (Género y Edades +18)
    const demoTop = chartTop + 43;
    const colW = (pageW - 28 - 8) / 2;

    // Gráfico 2: Género (Hombre / Mujer / Otros)
    doc.setTextColor(...NAVY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('Gráfico 2 · Clasificación por Género', 14, demoTop);

    const genderRows = [
      ['Hombres', stats.genderCounts.Hombre, [59, 111, 216]],
      ['Mujeres', stats.genderCounts.Mujer, [212, 98, 147]],
      ['Otros', stats.genderCounts.Otros, [45, 143, 111]]
    ];
    const maxG = Math.max(1, ...genderRows.map((r) => r[1]));
    genderRows.forEach(([lbl, cnt, col], idx) => {
      const y = demoTop + 4 + idx * 6.4;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...TEXT);
      doc.text(lbl, 14, y + 3.2);
      const bx = 32;
      const bw = colW - 35;
      doc.setFillColor(238, 241, 247);
      doc.roundedRect(bx, y, bw, 4, 1, 1, 'F');
      if (cnt > 0) {
        doc.setFillColor(...col);
        doc.roundedRect(bx, y, Math.max(2, (cnt / maxG) * bw), 4, 1, 1, 'F');
      }
      const pct = stats.uniquePeople > 0 ? Math.round((cnt / stats.uniquePeople) * 100) : 0;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      doc.setTextColor(...NAVY);
      doc.text(`${cnt} (${pct}%)`, 14 + colW, y + 3.2, { align: 'right' });
    });

    // Gráfico 3: Rangos de Edad (+18)
    const rightX = 14 + colW + 8;
    doc.setTextColor(...NAVY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('Gráfico 3 · Rangos de Edad (+18)', rightX, demoTop);

    const ageRows = [
      ['18–30', stats.ageBuckets['18 a 30 años'] || 0, [59, 111, 216]],
      ['31–45', stats.ageBuckets['31 a 45 años'] || 0, [91, 99, 198]],
      ['46–60', stats.ageBuckets['46 a 60 años'] || 0, [217, 119, 54]],
      ['+60', stats.ageBuckets['Mayores (+60)'] || 0, [201, 74, 67]]
    ];
    const maxA = Math.max(1, ...ageRows.map((r) => r[1]));
    ageRows.forEach(([lbl, cnt, col], idx) => {
      const y = demoTop + 4 + idx * 5.6;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...TEXT);
      doc.text(lbl, rightX, y + 3);
      const bx = rightX + 15;
      const bw = colW - 28;
      doc.setFillColor(238, 241, 247);
      doc.roundedRect(bx, y, bw, 3.8, 1, 1, 'F');
      if (cnt > 0) {
        doc.setFillColor(...col);
        doc.roundedRect(bx, y, Math.max(2, (cnt / maxA) * bw), 3.8, 1, 1, 'F');
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      doc.setTextColor(...NAVY);
      doc.text(String(cnt), rightX + colW, y + 3, { align: 'right' });
    });

    // Tabla detallada por persona
    const bodyRows = deliveries.map((d) => {
      const p = beneficiaryMap.get(d.beneficiary_id);
      const name = p ? p.full_name : 'Persona eliminada';
      const gen = p ? (p.gender === 'Mujer' ? 'M' : p.gender === 'Otros' ? 'O' : 'H') : '—';
      const age = p && p.age !== '' ? String(p.age) : '—';
      const sum = (d.remeras || 0) + (d.pantalones || 0) + (d.abrigo || 0) + (d.medias || 0) + (d.ropa_interior || 0) + (d.zapatillas || 0);
      return [
        formatDateAR(d.delivery_date),
        name,
        gen,
        age,
        String(d.remeras || 0),
        String(d.pantalones || 0),
        String(d.abrigo || 0),
        String(d.medias || 0),
        String(d.ropa_interior || 0),
        String(d.zapatillas || 0),
        String(sum),
        d.volunteer_name || '—'
      ];
    });

    if (!bodyRows.length) {
      bodyRows.push(['—', 'Sin entregas registradas en este período', '—', '—', '0', '0', '0', '0', '0', '0', '0', '—']);
    }

    const footRow = [[
      '',
      `TOTALES (${stats.uniquePeople} pers.)`,
      `H:${stats.genderCounts.Hombre}`,
      `M:${stats.genderCounts.Mujer}`,
      String(stats.totals.remeras),
      String(stats.totals.pantalones),
      String(stats.totals.abrigo),
      String(stats.totals.medias),
      String(stats.totals.ropa_interior),
      String(stats.totals.zapatillas),
      String(stats.totalGarments),
      `${stats.totalDeliveries} ent.`
    ]];

    if (typeof doc.autoTable === 'function') {
      doc.autoTable({
        startY: demoTop + 30,
        head: [['Fecha', 'Apellido y Nombre', 'Gén', 'Edad', 'Rem', 'Pant', 'Abr', 'Med', 'R.Int', 'Zap', 'Tot', 'Voluntario']],
        body: bodyRows,
        foot: footRow,
        theme: 'grid',
        styles: { fontSize: 7.4, cellPadding: 2, textColor: TEXT, valign: 'middle' },
        headStyles: { fillColor: NAVY, textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
        footStyles: { fillColor: LIGHT, textColor: NAVY, fontStyle: 'bold', halign: 'center' },
        columnStyles: {
          0: { halign: 'center', cellWidth: 17.5 },
          1: { halign: 'left', cellWidth: 40 },
          2: { halign: 'center', cellWidth: 9.5 },
          3: { halign: 'center', cellWidth: 10 },
          4: { halign: 'center', cellWidth: 10.5 },
          5: { halign: 'center', cellWidth: 10.5 },
          6: { halign: 'center', cellWidth: 10 },
          7: { halign: 'center', cellWidth: 10 },
          8: { halign: 'center', cellWidth: 11 },
          9: { halign: 'center', cellWidth: 10 },
          10: { halign: 'center', cellWidth: 10.5, fontStyle: 'bold' },
          11: { halign: 'left' }
        },
        didDrawPage: (data) => {
          const pageCount = doc.internal.getNumberOfPages();
          doc.setFontSize(8);
          doc.setTextColor(130, 130, 130);
          doc.text(
            `Obra Bañadores — Salta · Página ${data.pageNumber} de ${pageCount}`,
            pageW / 2,
            doc.internal.pageSize.getHeight() - 8,
            { align: 'center' }
          );
        }
      });
    }

    const filename = `Estadisticas_ObraBanadores_${fileSlug || 'reporte'}.pdf`;
    doc.save(filename);
    return { mode: 'jspdf', filename };
  }

  function downloadPadronPDF({ beneficiaries, lastVisitMap, generatedBy }) {
    const countH = beneficiaries.filter((p) => p.gender === 'Hombre').length;
    const countM = beneficiaries.filter((p) => p.gender === 'Mujer').length;
    const countO = beneficiaries.filter((p) => p.gender === 'Otros').length;

    if (!window.jspdf || !window.jspdf.jsPDF) {
      const root = document.getElementById('print-report-root');
      if (root) {
        const rows = beneficiaries.map((p, i) => {
          const lv = lastVisitMap && lastVisitMap.get(p.id);
          return `<tr>
            <td>${i + 1}</td>
            <td class="left"><strong>${escapeHtml(p.full_name)}</strong></td>
            <td>${escapeHtml(p.gender)}</td>
            <td>${p.age !== '' ? p.age : '—'}</td>
            <td>${escapeHtml(p.size_top || '—')}</td>
            <td>${escapeHtml(p.size_pants || '—')}</td>
            <td>${lv && lv.lastDate ? formatDateAR(lv.lastDate) : 'Sin visitas'}</td>
            <td class="left">${escapeHtml(p.notes || '—')}</td>
          </tr>`;
        }).join('');
        root.innerHTML = `
          <div class="pr-header">
            <div><div class="pr-title">Obra Bañadores</div><div class="pr-sub">— Salta — · Padrón de Personas</div></div>
            <div style="text-align:right;font-size:11px;">Total: ${beneficiaries.length} (H: ${countH} · M: ${countM} · Otros: ${countO})</div>
          </div>
          <table class="pr-table">
            <thead><tr><th>N°</th><th class="left">Apellido y Nombre</th><th>Género</th><th>Edad</th><th>Remera</th><th>Pantalón</th><th>Últ. Asistencia</th><th class="left">Observaciones</th></tr></thead>
            <tbody>${rows || '<tr><td colspan="8">Sin personas registradas.</td></tr>'}</tbody>
          </table>`;
        window.print();
      }
      return { mode: 'print' };
    }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();

    doc.setFillColor(...NAVY);
    doc.rect(0, 0, pageW, 27, 'F');
    doc.setFillColor(...RED);
    doc.rect(0, 27, pageW, 2, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.text('OBRA BAÑADORES', 14, 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.8);
    doc.text('— Salta —  ·  Padrón Completo de Personas', 14, 19);

    doc.setFontSize(8.5);
    doc.text(`Emitido: ${new Date().toLocaleString('es-AR')}`, pageW - 14, 12, { align: 'right' });
    doc.text(`Responsable: ${generatedBy || '—'}`, pageW - 14, 19, { align: 'right' });

    doc.setFillColor(...LIGHT);
    doc.roundedRect(14, 33, pageW - 28, 11, 2, 2, 'F');
    doc.setTextColor(...NAVY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.text(
      `Total registradas: ${beneficiaries.length}   |   Hombres: ${countH}   |   Mujeres: ${countM}   |   Otros: ${countO}`,
      18,
      40
    );

    const bodyRows = beneficiaries.map((p, idx) => {
      const lv = lastVisitMap && lastVisitMap.get(p.id);
      return [
        String(idx + 1),
        p.full_name,
        p.dni || '—',
        p.gender || '—',
        p.age !== '' && p.age !== null && p.age !== undefined ? String(p.age) : '—',
        p.size_top || '—',
        p.size_pants || '—',
        lv && lv.lastDate ? formatDateAR(lv.lastDate) : 'Sin visitas'
      ];
    });

    if (!bodyRows.length) {
      bodyRows.push(['—', 'Todavía no hay personas cargadas en el padrón', '—', '—', '—', '—', '—', '—']);
    }

    if (typeof doc.autoTable === 'function') {
      doc.autoTable({
        startY: 48,
        head: [['N°', 'Apellido y Nombre', 'DNI', 'Género', 'Edad', 'Remera', 'Pantalón', 'Últ. Asist.']],
        body: bodyRows,
        theme: 'grid',
        styles: { fontSize: 8, cellPadding: 2.3, textColor: TEXT, valign: 'middle' },
        headStyles: { fillColor: NAVY, textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
        columnStyles: {
          0: { halign: 'center', cellWidth: 10 },
          1: { halign: 'left', cellWidth: 52, fontStyle: 'bold' },
          2: { halign: 'center', cellWidth: 22 },
          3: { halign: 'center', cellWidth: 17 },
          4: { halign: 'center', cellWidth: 13 },
          5: { halign: 'center', cellWidth: 18 },
          6: { halign: 'center', cellWidth: 20 },
          7: { halign: 'center' }
        },
        didDrawPage: (data) => {
          const pageCount = doc.internal.getNumberOfPages();
          doc.setFontSize(8);
          doc.setTextColor(130, 130, 130);
          doc.text(
            `Obra Bañadores — Salta · Padrón de Personas · Página ${data.pageNumber} de ${pageCount}`,
            pageW / 2,
            doc.internal.pageSize.getHeight() - 8,
            { align: 'center' }
          );
        }
      });
    }

    const filename = `Padron_ObraBanadores_${new Date().toISOString().slice(0, 10)}.pdf`;
    doc.save(filename);
    return { mode: 'jspdf', filename };
  }

  // Dibuja UNA Ficha completa con foto en formato hoja A4 dentro de jsPDF
  function renderFichaA4Page(doc, ficha, num, generatedBy) {
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();

    // Encabezado azul + franja roja
    doc.setFillColor(...NAVY);
    doc.rect(0, 0, pageW, 26, 'F');
    doc.setFillColor(...RED);
    doc.rect(0, 26, pageW, 2, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text('OBRA BAÑADORES', 14, 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text('— Salta —  ·  Ficha Personal', 14, 19);

    doc.setFontSize(8.2);
    doc.text(`Emitido: ${new Date().toLocaleDateString('es-AR')}`, pageW - 14, 12, { align: 'right' });
    doc.text(`Responsable: ${generatedBy || '—'}`, pageW - 14, 19, { align: 'right' });

    // Cabecera de la persona: Foto a la izquierda + Datos clave a la derecha
    const topY = 34;
    const photoSize = 36;
    doc.setFillColor(...LIGHT);
    doc.roundedRect(14, topY, pageW - 28, photoSize + 6, 3, 3, 'F');

    // Recuadro / foto de la persona
    const px = 18;
    const py = topY + 3;
    if (ficha.photo_url && ficha.photo_url.startsWith('data:image/')) {
      try {
        const fmt = ficha.photo_url.includes('image/png') ? 'PNG' : 'JPEG';
        doc.addImage(ficha.photo_url, fmt, px, py, photoSize, photoSize);
      } catch (_) {
        doc.setFillColor(220, 226, 240);
        doc.roundedRect(px, py, photoSize, photoSize, 2, 2, 'F');
      }
    } else {
      doc.setFillColor(220, 226, 240);
      doc.roundedRect(px, py, photoSize, photoSize, 2, 2, 'F');
      doc.setTextColor(...NAVY);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text('SIN FOTO', px + photoSize / 2, py + photoSize / 2 + 2, { align: 'center' });
    }

    const infoX = px + photoSize + 8;
    doc.setTextColor(...NAVY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text(ficha.full_name || 'Sin nombre', infoX, py + 10);

    doc.setTextColor(...TEXT);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(`DNI: ${ficha.dni || '—'}    |    CUIL: ${ficha.cuil || '—'}`, infoX, py + 18);
    doc.text(`Género: ${ficha.gender || '—'}    |    Edad: ${ficha.age !== '' && ficha.age !== null && ficha.age !== undefined ? `${ficha.age} años` : '—'}`, infoX, py + 25);
    doc.text(`Fecha de nacimiento: ${ficha.birth_date ? formatDateAR(ficha.birth_date) : '—'}`, infoX, py + 32);

    // Tabla estructurada con todos los campos confidenciales ocupando la hoja A4
    const docsNames = Array.isArray(ficha.attachments) && ficha.attachments.length
      ? ficha.attachments.map((a) => a.name).join(' · ')
      : 'Sin documentación adjunta';

    const dniStatusTxt = ficha.dni_status || (ficha.dni ? 'Tiene DNI' : 'Sin relevar');
    const rows = [
      ['Nombre y Apellido', ficha.full_name || '—'],
      ['DNI N° / Estado', `${ficha.dni || '—'}   |   ${dniStatusTxt}`],
      ['CUIL / Teléfono celular', `CUIL: ${ficha.cuil || '—'}   |   Tel: ${ficha.phone || '—'}`],
      ['Edad / Género', `${ficha.age !== '' && ficha.age !== null && ficha.age !== undefined ? `${ficha.age} años` : '—'}   |   ${ficha.gender || '—'}`],
      ['Fecha de nacimiento', ficha.birth_date ? formatDateAR(ficha.birth_date) : '—'],
      ['Lugar de nacimiento', ficha.birth_place || '—'],
      ['Lugar donde se encuentra', ficha.current_location || '—'],
      ['Dirección de referencia', ficha.reference_address || '—'],
      ['Grupo Familiar', ficha.family_group || '—'],
      ['Teléfono familiar o contacto', ficha.family_phone || '—'],
      ['Salud', ficha.health || '—'],
      ['Estudios', ficha.education || '—'],
      ['Oficio', ficha.trade || '—'],
      ['Trabajos', ficha.jobs || '—'],
      ['Fundaciones o Instituciones que asiste', ficha.institutions || '—'],
      ['Documentación adjunta', docsNames],
      ['Observaciones', ficha.observations || '—']
    ];

    if (typeof doc.autoTable === 'function') {
      doc.autoTable({
        startY: topY + photoSize + 12,
        head: [['Campo', 'Detalle registrado']],
        body: rows,
        theme: 'grid',
        margin: { left: 14, right: 14 },
        styles: { fontSize: 9.2, cellPadding: 3.3, textColor: TEXT, valign: 'top', overflow: 'linebreak' },
        headStyles: { fillColor: NAVY, textColor: [255, 255, 255], fontStyle: 'bold' },
        columnStyles: {
          0: { cellWidth: 62, fontStyle: 'bold', textColor: NAVY, fillColor: [246, 248, 253] },
          1: { cellWidth: pageW - 28 - 62 }
        }
      });
    }

    doc.setFontSize(8);
    doc.setTextColor(130, 130, 130);
    doc.text(
      'Obra Bañadores — Salta — Uso reservado',
      pageW / 2,
      pageH - 9,
      { align: 'center' }
    );
  }

  function downloadSingleFichaPDF({ ficha, num, generatedBy }) {
    if (!window.jspdf || !window.jspdf.jsPDF) {
      throw new Error('La librería PDF todavía se está cargando. Verificá tu conexión e intentá nuevamente.');
    }
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    renderFichaA4Page(doc, ficha, num || 1, generatedBy);
    const slug = String(ficha.full_name || 'ficha').replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 32);
    const filename = `Ficha_${num || 1}_${slug}.pdf`;
    doc.save(filename);
    return { mode: 'jspdf', filename };
  }

  function downloadAllFichasPDF({ fichas, generatedBy }) {
    if (!fichas || !fichas.length) {
      throw new Error('No hay fichas cargadas para descargar.');
    }
    if (!window.jspdf || !window.jspdf.jsPDF) {
      throw new Error('La librería PDF todavía se está cargando. Verificá tu conexión e intentá nuevamente.');
    }
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    fichas.forEach((f, idx) => {
      if (idx > 0) doc.addPage();
      renderFichaA4Page(doc, f, idx + 1, generatedBy);
    });
    const filename = `Fichas_Completas_ObraBanadores_${new Date().toISOString().slice(0, 10)}.pdf`;
    doc.save(filename);
    return { mode: 'jspdf', filename };
  }

  function downloadAlmacenPDF({ items, freezers, movements, generatedBy }) {
    if (!window.jspdf || !window.jspdf.jsPDF) {
      throw new Error('La librería PDF todavía se está cargando. Verificá tu conexión e intentá nuevamente.');
    }
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();

    doc.setFillColor(...NAVY);
    doc.rect(0, 0, pageW, 27, 'F');
    doc.setFillColor(...RED);
    doc.rect(0, 27, pageW, 2, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.text('Obra Bañadores — Salta', 14, 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text('Reporte de Almacén, Merienda y Freezers', 14, 21);

    doc.setFontSize(8.5);
    doc.text(`Emitido: ${new Date().toLocaleDateString('es-AR')}`, pageW - 14, 13, { align: 'right' });
    if (generatedBy) doc.text(`Por: ${generatedBy}`, pageW - 14, 20, { align: 'right' });

    let curY = 36;
    doc.setTextColor(...NAVY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('Estado de Freezers (Pan)', 14, curY);
    curY += 5;
    (freezers || []).forEach((f) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(...TEXT);
      const st = f.has_bread ? `Pan disponible (${f.bags || 1} bolsa/s)` : 'Sin pan disponible';
      doc.text(`• ${f.label}: ${st}${f.note ? ` — ${f.note}` : ''}`, 16, curY);
      curY += 5.5;
    });

    curY += 3;
    const itemRows = (items || []).map((i) => [
      i.section === 'merienda' ? 'Merienda' : 'Almacén General',
      i.name,
      String(i.quantity || 0),
      i.unit || 'unidades'
    ]);

    if (typeof doc.autoTable === 'function') {
      doc.autoTable({
        startY: curY,
        head: [['Sección', 'Insumo', 'Cantidad', 'Unidad']],
        body: itemRows.length ? itemRows : [['—', 'Sin insumos cargados', '0', '—']],
        theme: 'grid',
        styles: { fontSize: 8.5, cellPadding: 2.5, textColor: TEXT },
        headStyles: { fillColor: NAVY, textColor: [255, 255, 255], fontStyle: 'bold' },
        columnStyles: { 2: { halign: 'center', fontStyle: 'bold' } }
      });

      const afterItemsY = (doc.lastAutoTable && doc.lastAutoTable.finalY ? doc.lastAutoTable.finalY : curY + 30) + 10;
      doc.setTextColor(...NAVY);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.text('Últimos Retiros y Reposiciones', 14, afterItemsY);

      const moveRows = (movements || []).slice(0, 40).map((m) => [
        m.created_at ? new Date(m.created_at).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—',
        m.action === 'in' ? 'Reposición (+)' : 'Retiro (−)',
        m.item_name,
        `${m.qty} ${m.unit || ''}`.trim(),
        m.location || 'Almacén',
        m.volunteer_name || '—'
      ]);

      doc.autoTable({
        startY: afterItemsY + 3,
        head: [['Fecha', 'Movimiento', 'Insumo', 'Cant.', 'Sector', 'Voluntario']],
        body: moveRows.length ? moveRows : [['—', '—', 'Sin movimientos registrados', '—', '—', '—']],
        theme: 'grid',
        styles: { fontSize: 7.8, cellPadding: 2, textColor: TEXT },
        headStyles: { fillColor: [67, 94, 168], textColor: [255, 255, 255], fontStyle: 'bold' }
      });
    }

    const filename = `Almacen_ObraBanadores_${new Date().toISOString().slice(0, 10)}.pdf`;
    doc.save(filename);
    return { mode: 'jspdf', filename };
  }

  return {
    computeSummary,
    getAgeBucket,
    downloadPDF,
    downloadPadronPDF,
    downloadSingleFichaPDF,
    downloadAllFichasPDF,
    downloadAlmacenPDF,
    openPrintPDF
  };
})();
