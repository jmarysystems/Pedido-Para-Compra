// Pedidos de compra: lista, busca, itens, recebimento/NF, edição, exclusão e impressão.
import { sb, listar, criar, atualizar, excluir } from '../api.js?v=20261216c';
import * as ui from '../ui.js?v=20261216c';

const BADGE = {
  gerado: 'Gerado', enviado: 'Enviado', recebido: 'Recebido', cancelado: 'Cancelado',
};

const SITUACOES = ['gerado', 'enviado', 'recebido', 'cancelado'];

const RECEBIMENTOS = [
  { valor: 'total', rotulo: 'Recebido total' },
  { valor: 'parcial', rotulo: 'Recebido parcial' },
  { valor: 'nao', rotulo: 'Não recebido' },
];

const rotuloRecebimento = (v) =>
  ({ total: 'recebido total', parcial: 'recebido parcial' }[v] || 'não recebido');

const badgeRecebimento = (v) =>
  v === 'total' ? 'badge-ok' : (v === 'parcial' ? 'badge-alerta' : 'badge-neutro');

const LOJAS = [
  { valor: 'b7a4f02e-581b-4e60-9beb-917b9cf7f94c', rotulo: 'LOJA 01 - JERUSALEM' },
  { valor: 'd51d158a-d7c3-4212-a151-95162e36db43', rotulo: 'LOJA 02 - SANTANA' },
  { valor: '42ad3c3e-ea4b-4eaa-8a46-86caa79e5a0f', rotulo: 'LOJA 03 - FLUMINENSE' },
  { valor: 'e7b34df9-e875-416b-af68-3d63ef3302f2', rotulo: 'LOJA 04 - ARACAPÉ' },
];
const nomeLoja = (id) => (LOJAS.find((l) => l.valor === id) || {}).rotulo || '';

const brl = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const num = (v) => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 });

export async function render(raiz, ctx) {
  ctx.setTitulo('Pedido de Compra');

  const podeEditar = ctx.pode('pedido', 'editar');
  const podeExcluir = ctx.pode('pedido', 'excluir');

  const pedidos = await listar('pedidos_gerados', {
    select: '*, fornecedores(codigo_fornecedor, razao_social, nome_fantasia, cnpj_cpf), pedido_itens(*)',
    ordem: 'numero',
    asc: false,
  });

  let selecionado = null;

  raiz.innerHTML = `
    <div class="abas" id="abas">
      <button type="button" class="aba aba-ativa" data-aba="pedidos">Pedidos</button>
      <button type="button" class="aba" data-aba="novo" id="aba-novo" hidden>Novo Pedido</button>
    </div>
    <div id="painel-pedidos">
    <div class="cartao">
      <div class="cartao-topo"><h2>${pedidos.length} pedido(s) de compra</h2>
        ${podeEditar ? '<button type="button" class="botao-primario" id="novo-pedido">Novo pedido de compra</button>' : ''}
      </div>
      <p class="sub">Abra os itens, registre o recebimento e a nota fiscal, edite, exclua ou imprima o pedido.</p>
      <div class="grade grade-2">
        <label class="campo"><span>Número do Pedido</span>
          <input type="search" id="busca-numero" placeholder="Ex.: PED-2026-00008" autocomplete="off"></label>
        <label class="campo"><span>Código Auxiliar</span>
          <input type="search" id="busca-codigo-auxiliar" placeholder="Número do pedido no CISSPoder" autocomplete="off"></label>
        <label class="campo"><span>Código do fornecedor (CNPJ/CPF ou código)</span>
          <input type="search" id="busca-codigo-fornecedor-lista" placeholder="Ex.: 13406 ou 59.795.061" autocomplete="off"></label>
        <label class="campo"><span>Descrição do fornecedor</span>
          <input type="search" id="busca-descricao-fornecedor" autocomplete="off"></label>
        <label class="campo"><span>Data</span>
          <input type="date" id="busca-data"></label>
      </div>
    </div>

    <div id="barra-selecao" class="cartao" hidden
         style="padding:12px 16px;background:#eef3fb;border-color:#cfe0f6">
      <div class="linha-acoes">
        <strong id="selecionado-info"></strong>
        ${podeEditar ? '<button type="button" class="botao-pequeno" id="editar">Editar</button>' : ''}
        ${podeExcluir ? '<button type="button" class="botao-pequeno botao-perigo" id="excluir">Excluir</button>' : ''}
        <button type="button" class="botao-pequeno" id="cancelar-selecao">Cancelar</button>
      </div>
    </div>

    <div id="lista"></div>
    </div>
    <div id="painel-novo" hidden></div>`;

  const lista = raiz.querySelector('#lista');

  function mostrarAba(nome) {
    for (const b of raiz.querySelectorAll('#abas .aba')) {
      b.classList.toggle('aba-ativa', b.dataset.aba === nome);
    }
    raiz.querySelector('#painel-pedidos').hidden = nome !== 'pedidos';
    raiz.querySelector('#painel-novo').hidden = nome !== 'novo';
  }
  for (const b of raiz.querySelectorAll('#abas .aba')) {
    b.addEventListener('click', () => mostrarAba(b.dataset.aba));
  }
  const barra = raiz.querySelector('#barra-selecao');
  const buscas = {
    numero: raiz.querySelector('#busca-numero'),
    codigoAuxiliar: raiz.querySelector('#busca-codigo-auxiliar'),
    codigoFornecedor: raiz.querySelector('#busca-codigo-fornecedor-lista'),
    descricaoFornecedor: raiz.querySelector('#busca-descricao-fornecedor'),
    data: raiz.querySelector('#busca-data'),
  };
  const normalizar = (t) => String(t || '').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const soDigitos = (t) => String(t || '').replace(/\D/g, '');

  function atualizarBarra() {
    barra.hidden = !selecionado;
    if (selecionado) {
      raiz.querySelector('#selecionado-info').textContent =
        `Selecionado: ${selecionado.numero} — ${selecionado.fornecedores?.razao_social || '—'}`;
    }
  }

  function cartao(p) {
    const itens = p.pedido_itens || [];
    const codigoFornecedor = p.fornecedores?.codigo_fornecedor;
    const fornecedor = codigoFornecedor
      ? `${codigoFornecedor} - ${p.fornecedores?.razao_social || '—'}`
      : (p.fornecedores?.razao_social || '—');
    const marcado = selecionado && selecionado.id === p.id;

    return `
      <div class="cartao" data-id="${ui.esc(p.id)}"
           style="${marcado ? 'border-color:#2f7fd1;box-shadow:0 0 0 1px #2f7fd1 inset' : ''}">
        <div class="cartao-topo">
          <div class="linha-acoes" style="align-items:flex-start">
            <input type="radio" name="sel" data-sel="${ui.esc(p.id)}" ${marcado ? 'checked' : ''}
                   style="margin-top:6px;width:18px;height:18px;cursor:pointer">
            <div>
              <h2 style="display:flex;align-items:center;gap:10px">
                ${ui.esc(p.numero)}
                <span class="badge">${ui.esc(BADGE[p.status] || p.status || '—')}</span>
                <span class="badge ${badgeRecebimento(p.recebimento)}">
                  ${rotuloRecebimento(p.recebimento)}</span>
                <span class="badge">${p.link_pedido ? 'Finalizado' : 'Não Finalizado'}</span>
              </h2>
              <p class="sub" style="margin:6px 0 0">
                ${ui.esc(fornecedor)}${p.loja_id ? ` · ${ui.esc(nomeLoja(p.loja_id))}` : ''} · ${ui.dataBR(p.data_pedido)} · ${itens.length} item(ns) ·
                total <strong>${brl(p.valor_total)}</strong> ·
                ${p.nota_fiscal ? `NF ${ui.esc(p.nota_fiscal)}` : 'sem nota fiscal'}
                ${p.enviado_em ? ` · enviado em ${ui.dataHoraBR(p.enviado_em)}` : ''}
              </p>
            </div>
          </div>
          <div class="linha-acoes">
            <button type="button" class="botao-pequeno" data-itens="${ui.esc(p.id)}">Abrir</button>
            ${podeEditar ? `<button type="button" class="botao-pequeno" data-receber="${ui.esc(p.id)}">Recebimento / NF</button>` : ''}
            <button type="button" class="botao-pequeno" data-imprimir="${ui.esc(p.id)}">Imprimir</button>
          </div>
        </div>
      </div>`;
  }

  function desenhar() {
    const numero = normalizar(buscas.numero.value);
    const codigoAuxiliar = normalizar(buscas.codigoAuxiliar.value);
    const codigoFornecedor = normalizar(buscas.codigoFornecedor.value);
    const codigoFornecedorDigitos = soDigitos(buscas.codigoFornecedor.value);
    const descricaoFornecedor = normalizar(buscas.descricaoFornecedor.value);
    const data = buscas.data.value;
    const filtrando = numero || codigoAuxiliar || codigoFornecedor || descricaoFornecedor || data;
    const visiveis = pedidos.filter((p) => {
      const f = p.fornecedores || {};
      if (numero && !normalizar(p.numero).includes(numero)) return false;
      if (codigoAuxiliar && !normalizar(p.codigo_auxiliar).includes(codigoAuxiliar)) return false;
      if (codigoFornecedor
        && !normalizar(f.codigo_fornecedor).includes(codigoFornecedor)
        && !(codigoFornecedorDigitos
          && soDigitos(f.cnpj_cpf).includes(codigoFornecedorDigitos))) return false;
      if (descricaoFornecedor
        && !normalizar(f.razao_social).includes(descricaoFornecedor)
        && !normalizar(f.nome_fantasia).includes(descricaoFornecedor)) return false;
      if (data && String(p.data_pedido || p.criado_em || '').slice(0, 10) !== data) return false;
      return true;
    });

    lista.innerHTML = visiveis.length
      ? visiveis.map(cartao).join('')
      : ui.vazio(filtrando ? 'Nenhum pedido encontrado.' : 'Nenhum pedido de compra gerado.');
    ligar();
    atualizarBarra();
  }

  function ligar() {
    for (const r of lista.querySelectorAll('[data-sel]')) {
      r.addEventListener('change', () => {
        selecionado = pedidos.find((p) => p.id === r.dataset.sel) || null;
        desenhar();
      });
    }
    for (const b of lista.querySelectorAll('[data-itens]')) {
      b.addEventListener('click', () => modalNovo(pedidos.find((p) => p.id === b.dataset.itens)));
    }
    for (const b of lista.querySelectorAll('[data-receber]')) {
      b.addEventListener('click', () => modalRecebimento(pedidos.find((p) => p.id === b.dataset.receber)));
    }
    for (const b of lista.querySelectorAll('[data-imprimir]')) {
      b.addEventListener('click', () => imprimir(pedidos.find((p) => p.id === b.dataset.imprimir)));
    }
  }

  for (const campo of Object.values(buscas)) campo.addEventListener('input', desenhar);

  // ------------------------------------------------------------- editar
  function modalEditar(p) {
    const itens = (p.pedido_itens || []).map((i) => ({ ...i }));
    const removidos = [];

    const { fechar, corpo } = ui.modal({
      titulo: `Editar pedido — ${p.numero}`,
      largura: '960px',
      corpo: `
        <form id="form" class="grade grade-2">
          ${ui.campoTexto('Número', 'numero', p.numero, { obrigatorio: true })}
          ${ui.campoSelect('Situação', 'status',
            SITUACOES.map((s) => ({ valor: s, rotulo: BADGE[s] })), p.status || 'gerado')}
          ${ui.campoTexto('Data do pedido', 'data_pedido', p.data_pedido || '', { tipo: 'date' })}
          ${ui.campoSelect('Loja', 'loja_id',
            [{ valor: '', rotulo: 'Selecione a loja' }, ...LOJAS], p.loja_id || '')}
          ${ui.campoTexto('Nota fiscal', 'nota_fiscal', p.nota_fiscal || '')}
          ${ui.campoSelect('Recebimento', 'recebimento',
            RECEBIMENTOS, p.recebimento || 'nao', { obrigatorio: true })}
          <label class="campo"><span>Observação</span>
            <input name="observacao" value="${ui.esc(p.observacao || '')}"></label>

          <div class="campo-largo" style="margin-top:6px">
            <div class="cartao-topo" style="margin-bottom:8px">
              <strong>Itens do pedido</strong>
              <button type="button" class="botao-pequeno" id="add-item">Adicionar item</button>
            </div>
            <div class="tabela-rolagem"><table id="tabela-itens">
              <thead><tr><th>SKU</th><th>Descrição</th>
                <th>QTD Pedido</th><th>UN Pedido</th><th>CUSTO Pedido</th><th>TIPO</th><th class="num">Total</th>
                <th>QTD Nota Fiscal</th><th>UN Nota Fiscal</th><th>CUSTO Nota Fiscal</th>
                <th class="num">Total NF</th><th></th></tr></thead>
              <tbody></tbody>
              <tfoot><tr><th colspan="6">Total do pedido</th>
                <th class="num" id="total-itens">—</th><th></th></tr></tfoot>
            </table></div>
          </div>

          <div class="linha-acoes campo-largo">
            <button type="submit" class="botao-primario">Salvar</button>
            <button type="button" id="cancelar">Cancelar</button>
          </div>
        </form>`,
    });

    const tbody = corpo.querySelector('#tabela-itens tbody');
    const totalEl = corpo.querySelector('#total-itens');

    function recalcular() {
      let total = 0;
      for (const i of itens) {
        const qtd = Number(i.quantidade) || 0;
        const custo = Number(i.valor_de_custo_do_fornecedor) || 0;
        i.valor_total = Math.round(qtd * custo * 100) / 100;
        total += i.valor_total;
      }
      totalEl.textContent = brl(total);
    }

    function desenharItens() {
      tbody.innerHTML = itens.map((i, idx) => `
        <tr data-i="${idx}">
          <td><input data-campo="sku" value="${ui.esc(i.sku || '')}" style="width:90px"></td>
          <td><input data-campo="descricao" value="${ui.esc(i.descricao || '')}" style="min-width:180px"></td>
          <td><input data-campo="quantidade" type="number" step="0.001"
                     value="${i.quantidade ?? ''}" style="width:80px"></td>
          <td><input data-campo="unidade" value="${ui.esc(i.unidade || '')}" style="width:60px"></td>
          <td><input data-campo="valor_de_custo_do_fornecedor" type="number" step="0.01"
                     value="${i.valor_de_custo_do_fornecedor ?? ''}" style="width:90px"></td>
          <td><select data-campo="tipo" style="width:95px">
            <option value="COMPRA" ${i.tipo !== 'BONIF.' ? 'selected' : ''}>COMPRA</option>
            <option value="BONIF." ${i.tipo === 'BONIF.' ? 'selected' : ''}>BONIF.</option>
          </select></td>
          <td class="num">${brl(i.valor_total)}</td>
          <td><input data-campo="quantidade_nf" type="number" step="0.001"
                     value="${i.quantidade_nf ?? ''}" style="width:80px"></td>
          <td><input data-campo="unidade_nf" value="${ui.esc(i.unidade_nf || '')}" style="width:60px"></td>
          <td><input data-campo="valor_de_custo_nf" type="number" step="0.01"
                     value="${i.valor_de_custo_nf ?? ''}" style="width:90px"></td>
          <td class="num">${brl(i.valor_total_nf)}</td>
          <td><button type="button" class="botao-pequeno botao-perigo"
                     data-remover-item="${idx}">×</button></td>
        </tr>`).join('') || '<tr><td colspan="12">Pedido sem itens.</td></tr>';

      for (const input of tbody.querySelectorAll('[data-campo]')) {
        input.addEventListener('input', () => {
          const idx = Number(input.closest('tr').dataset.i);
          const campo = input.dataset.campo;
          const numericos = ['quantidade', 'valor_de_custo_do_fornecedor',
                             'quantidade_nf', 'valor_de_custo_nf'];
          itens[idx][campo] = numericos.includes(campo)
            ? (input.value === '' ? null : Number(input.value))
            : input.value;
          recalcular();
          desenharTotais();
        });
      }

      for (const b of tbody.querySelectorAll('[data-remover-item]')) {
        b.addEventListener('click', () => {
          const idx = Number(b.dataset.removerItem);
          const item = itens[idx];
          if (item && item.id) removidos.push(item.id);
          itens.splice(idx, 1);
          recalcular();
          desenharItens();
        });
      }

      recalcular();
    }

    function desenharTotais() {
      for (const tr of tbody.querySelectorAll('tr[data-i]')) {
        const idx = Number(tr.dataset.i);
        const celulas = tr.querySelectorAll('td');
        if (celulas[6] && itens[idx]) celulas[6].textContent = brl(itens[idx].valor_total);
      }
    }

    desenharItens();

    corpo.querySelector('#add-item').addEventListener('click', () => {
      itens.push({
        descricao: '', quantidade: 1, unidade: 'UN', valor_de_custo_do_fornecedor: 0, tipo: 'COMPRA',
        quantidade_nf: null, unidade_nf: 'UN', valor_de_custo_nf: null,
      });
      desenharItens();
    });

    corpo.querySelector('#cancelar').addEventListener('click', fechar);

    corpo.querySelector('#form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const d = ui.dadosDoForm(ev.target);
      const botao = ev.target.querySelector('button[type="submit"]');
      botao.disabled = true;
      botao.textContent = 'Salvando…';

      try {
        await atualizar('pedidos_gerados', p.id, {
          numero: d.numero,
          status: d.status,
          data_pedido: d.data_pedido || null,
          nota_fiscal: d.nota_fiscal || null,
          nota_fiscal_em: d.nota_fiscal ? new Date().toISOString() : null,
          recebimento: d.recebimento || 'nao',
          observacao: d.observacao || null,
          loja_id: d.loja_id || null,
        });

        for (const id of removidos) {
          await sb.from('pedido_itens').delete().eq('id', id);
        }

        for (const i of itens) {
          // valor_total é coluna gerada no banco (qtd × custo)
          // valor_total e valor_total_nf são colunas geradas no banco
          const dados = {
            sku: i.sku || null,
            descricao: i.descricao || '(sem descrição)',
            quantidade: Number(i.quantidade) || 0,
            unidade: i.unidade || 'UN',
            valor_de_custo_do_fornecedor: Number(i.valor_de_custo_do_fornecedor) || 0,
            tipo: i.tipo === 'BONIF.' ? 'BONIF.' : 'COMPRA',
            quantidade_nf: i.quantidade_nf === null || i.quantidade_nf === ''
              ? null : Number(i.quantidade_nf),
            unidade_nf: i.unidade_nf || null,
            valor_de_custo_nf: i.valor_de_custo_nf === null || i.valor_de_custo_nf === ''
              ? null : Number(i.valor_de_custo_nf),
          };
          if (i.id) await sb.from('pedido_itens').update(dados).eq('id', i.id);
          else await sb.from('pedido_itens').insert({ ...dados, pedido_id: p.id });
        }

        fechar();
        ui.toast('Pedido atualizado.');
        selecionado = null;
        ctx.recarregar();
      } catch (erro) {
        ui.toast(erro.message, 'erro');
        botao.disabled = false;
        botao.textContent = 'Salvar';
      }
    });
  }

  // ------------------------------------------------------------- novo
  async function modalNovo(pedidoEditar = null) {
    const ano = new Date().getFullYear();
    const maior = pedidos.reduce((m, p) => {
      const n = Number(String(p.numero || '').split('-').pop()) || 0;
      return Math.max(m, n);
    }, 0);
    const numeroSugerido = `PED-${ano}-${String(maior + 1).padStart(5, '0')}`;
    const hoje = new Date().toISOString().slice(0, 10);
    const itens = pedidoEditar ? (pedidoEditar.pedido_itens || []).map((i) => ({ ...i })) : [];

    const painel = raiz.querySelector('#painel-novo');
    const abaNovo = raiz.querySelector('#aba-novo');
    abaNovo.textContent = pedidoEditar ? pedidoEditar.numero : 'Novo Pedido';
    abaNovo.hidden = false;
    mostrarAba('novo');
    painel.innerHTML = `
      <div class="abas" id="subabas">
        <button type="button" class="aba aba-ativa" data-sub="dados">Dados Básicos</button>
        <button type="button" class="aba" data-sub="produtos">Produtos</button>
        <button type="button" class="aba" data-sub="financeiro">Financeiro</button>
      </div>
      <form id="form-novo">
        <div id="sub-dados">
          <div class="cartao">
            <div class="cartao-topo"><h2>${pedidoEditar ? `Editar pedido — ${ui.esc(pedidoEditar.numero)}` : 'Novo pedido de compra'}</h2></div>
            <div class="grade grade-2">
              <label class="campo"><span>Número</span>
                <input name="numero" value="${pedidoEditar ? ui.esc(pedidoEditar.numero) : numeroSugerido}" readonly
                       style="background:#eef2f7;color:#5b6b80"></label>
              <label class="campo"><span>Código do fornecedor (CNPJ/CPF ou código) *</span>
                <input name="fornecedor_codigo" list="lista-fornecedor-codigo" required
                       placeholder="Ex.: 13406 ou 59.795.061" autocomplete="off">
                <datalist id="lista-fornecedor-codigo"></datalist></label>
              <label class="campo"><span>Descrição do fornecedor</span>
                <input name="fornecedor_descricao" list="lista-fornecedor-descricao"
                       placeholder="Nome do fornecedor" autocomplete="off">
                <datalist id="lista-fornecedor-descricao"></datalist></label>
              ${ui.campoTexto('Data do pedido', 'data_pedido', pedidoEditar?.data_pedido || hoje, { tipo: 'date' })}
              ${ui.campoSelect('Loja', 'loja_id',
                [{ valor: '', rotulo: 'Selecione a loja' }, ...LOJAS],
                pedidoEditar?.loja_id || '', { obrigatorio: true })}
              ${ui.campoTexto('Código Auxiliar', 'codigo_auxiliar', pedidoEditar?.codigo_auxiliar || '')}
              ${ui.campoTexto('Número do Pedido do Fornecedor', 'numero_pedido_fornecedor',
                pedidoEditar?.numero_pedido_fornecedor || '')}
              <label class="campo"><span>STATUS</span>
                <input value="${pedidoEditar?.link_pedido ? 'Finalizado' : 'Não Finalizado'}"
                  readonly style="background:#eef1f5;color:#5b6b7f"></label>
              <label class="campo" style="grid-column:-2 / -1;grid-row:span 2"><span>Observação</span>
                <textarea name="observacao" rows="4"
                  style="width:100%;height:100%;resize:vertical">${ui.esc(pedidoEditar?.observacao || '')}</textarea></label>
              <label class="campo" style="grid-column:1 / 4"><span>Link do Pedido</span>
                <input name="link_pedido" value="${ui.esc(pedidoEditar?.link_pedido || '')}"
                  placeholder="Endereço do pedido no GitHub"></label>
            </div>
          </div>
        </div>

        <div id="sub-produtos" hidden>
          <div class="cartao">
            <div class="cartao-topo"><h2>Consultar produtos</h2></div>
            <div class="grade grade-2">
              <label class="campo"><span>SKU/EAN</span>
                <input id="busca-sku" placeholder="Digite o SKU ou EAN" autocomplete="off"></label>
              <label class="campo"><span>Descrição do Produto</span>
                <input id="busca-descricao" placeholder="Digite a descrição do produto" autocomplete="off"></label>
              <label class="campo"><span>Código do Produto Por Fornecedor</span>
                <input id="busca-codigo-fornecedor" placeholder="Código interno do fornecedor" autocomplete="off"></label>
            </div>
            <p class="sub" id="produtos-info">Digite o SKU/EAN ou a descrição para consultar.</p>
            <div class="tabela-rolagem"><table id="tabela-produtos">
              <thead><tr><th>SKU</th><th>EAN</th><th>Código do Produto Por Fornecedor</th><th>Descrição</th>
                <th>Valor Unitário</th><th>Quantidade</th><th class="num">Subtotal</th><th></th></tr></thead>
              <tbody></tbody>
            </table></div>
          </div>
          <div class="cartao">
            <div style="margin-top:14px">
              <div class="cartao-topo" style="margin-bottom:8px">
                <strong>Itens do pedido</strong>
                
              </div>
              <div class="tabela-rolagem"><table id="tabela-itens-novo">
                <thead><tr><th>SKU</th><th>EAN</th><th>Código do Produto Por Fornecedor</th><th>Descrição</th><th>QTD Pedido</th>
                  <th>UN Pedido</th><th>CUSTO Pedido</th><th>TIPO</th><th class="num">Total</th><th></th></tr></thead>
                <tbody></tbody>
                <tfoot><tr><th colspan="8">Total do pedido</th>
                  <th class="num" id="total-novo">—</th><th></th></tr></tfoot>
              </table></div>
            </div>
          </div>
        </div>

        <div id="sub-financeiro" hidden>
          <div class="cartao">
            <div class="cartao-topo"><h2>Financeiro</h2></div>
            <div class="grade grade-2">
              ${ui.campoSelect('Forma de Pagamento', 'forma_pagamento',
                [{ valor: '', rotulo: 'Selecione' },
                 { valor: 'boleto', rotulo: 'Boleto' },
                 { valor: 'pix', rotulo: 'Pix' },
                 { valor: 'transferencia', rotulo: 'Transferência' },
                 { valor: 'cartao', rotulo: 'Cartão' },
                 { valor: 'dinheiro', rotulo: 'Dinheiro' }], pedidoEditar?.forma_pagamento || '')}
              ${ui.campoTexto('Prazo', 'prazo', pedidoEditar?.prazo || '', { placeholder: 'Ex.: 14/21/28 dias' })}
              ${ui.campoTexto('Data e hora do agendamento', 'agendamento',
                pedidoEditar?.agendamento ? pedidoEditar.agendamento.slice(0, 16) : '',
                { tipo: 'datetime-local' })}
            </div>
          </div>
        </div>

        <div class="linha-acoes" style="margin-top:14px">
          <button type="submit" class="botao-primario">${pedidoEditar ? 'Salvar pedido' : 'Criar pedido'}</button>
          <button type="button" id="cancelar-novo">Cancelar</button>
        </div>
      </form>`;
    const corpo = painel;
    const fechar = () => {
      painel.innerHTML = '';
      raiz.querySelector('#aba-novo').hidden = true;
      mostrarAba('pedidos');
    };

    for (const b of corpo.querySelectorAll('#subabas .aba')) {
      b.addEventListener('click', () => {
        for (const x of corpo.querySelectorAll('#subabas .aba')) {
          x.classList.toggle('aba-ativa', x === b);
        }
        for (const nome of ['dados', 'produtos', 'financeiro']) {
          corpo.querySelector(`#sub-${nome}`).hidden = nome !== b.dataset.sub;
        }
      });
    }

    // fornecedores para o campo de busca (código - razão social)
    const fornecedores = [];
    for (let ini = 0; ; ini += 1000) {
      const { data, error } = await sb.from('fornecedores')
        .select('id, codigo_fornecedor, razao_social, cnpj_cpf')
        .order('codigo_fornecedor').range(ini, ini + 999);
      if (error || !data || !data.length) break;
      fornecedores.push(...data);
      if (data.length < 1000) break;
    }
    corpo.querySelector('#lista-fornecedor-codigo').innerHTML = fornecedores
      .map((f) => `<option value="${ui.esc(f.codigo_fornecedor)}" label="${ui.esc(f.razao_social)}"></option>`).join('');
    corpo.querySelector('#lista-fornecedor-descricao').innerHTML = fornecedores
      .map((f) => `<option value="${ui.esc(f.razao_social)}" label="${ui.esc(f.codigo_fornecedor)}"></option>`).join('');
    const campoCodigo = corpo.querySelector('[name="fornecedor_codigo"]');
    const campoDescricao = corpo.querySelector('[name="fornecedor_descricao"]');
    if (pedidoEditar) {
      const f = fornecedores.find((x) => x.id === pedidoEditar.fornecedor_id);
      if (f) { campoCodigo.value = f.codigo_fornecedor; campoDescricao.value = f.razao_social; }
    }
    const soDigitos = (v) => String(v || '').replace(/\D/g, '');
    campoCodigo.addEventListener('change', () => {
      const f = fornecedores.find((x) => String(x.codigo_fornecedor) === campoCodigo.value.trim())
        || fornecedores.find((x) => soDigitos(x.cnpj_cpf) === soDigitos(campoCodigo.value));
      if (f) { campoCodigo.value = f.codigo_fornecedor; campoDescricao.value = f.razao_social; }
    });
    campoDescricao.addEventListener('change', () => {
      const f = fornecedores.find((x) => x.razao_social === campoDescricao.value.trim());
      if (f) campoCodigo.value = f.codigo_fornecedor;
    });

    const tbody = corpo.querySelector('#tabela-itens-novo tbody');
    const totalEl = corpo.querySelector('#total-novo');

    function recalcular() {
      let total = 0;
      for (const i of itens) {
        i.valor_total = Math.round((Number(i.quantidade) || 0)
          * (Number(i.valor_de_custo_do_fornecedor) || 0) * 100) / 100;
        total += i.valor_total;
      }
      totalEl.textContent = brl(total);
      return total;
    }

    function desenharItens() {
      tbody.innerHTML = itens.map((i, idx) => `
        <tr data-i="${idx}">
          <td>${ui.esc(i.sku || '')}</td>
          <td>${ui.esc(i.ean || '')}</td>
          <td>${ui.esc(i.codigo_produto_fornecedor || '')}</td>
          <td>${ui.esc(i.descricao || '')}</td>
          <td><input data-campo="quantidade" type="number" step="0.001"
                     value="${i.quantidade ?? ''}" style="width:80px"></td>
          <td><input data-campo="unidade" value="${ui.esc(i.unidade || 'UN')}" style="width:60px"></td>
          <td><input data-campo="valor_de_custo_do_fornecedor" type="number" step="0.01"
                     value="${i.valor_de_custo_do_fornecedor ?? ''}" style="width:90px"></td>
          <td><select data-campo="tipo" style="width:95px">
            <option value="COMPRA" ${i.tipo !== 'BONIF.' ? 'selected' : ''}>COMPRA</option>
            <option value="BONIF." ${i.tipo === 'BONIF.' ? 'selected' : ''}>BONIF.</option>
          </select></td>
          <td class="num">${brl(i.valor_total)}</td>
          <td><button type="button" class="botao-pequeno botao-perigo"
                     data-remover-item="${idx}">×</button></td>
        </tr>`).join('') || '<tr><td colspan="10">Nenhum item. Adicione pela aba Produtos.</td></tr>';

      for (const input of tbody.querySelectorAll('[data-campo]')) {
        input.addEventListener('input', () => {
          const idx = Number(input.closest('tr').dataset.i);
          const campo = input.dataset.campo;
          itens[idx][campo] = ['quantidade', 'valor_de_custo_do_fornecedor'].includes(campo)
            ? (input.value === '' ? null : Number(input.value)) : input.value;
          recalcular();
          const cel = input.closest('tr').querySelectorAll('td')[8];
          if (cel) cel.textContent = brl(itens[idx].valor_total);
        });
      }
      for (const b of tbody.querySelectorAll('[data-remover-item]')) {
        b.addEventListener('click', () => {
          itens.splice(Number(b.dataset.removerItem), 1);
          desenharItens();
        });
      }
      recalcular();
    }
    desenharItens();

    if (itens.some((i) => !i.ean && i.sku)) {
      sb.from('produtos').select('sku, ean')
        .in('sku', itens.filter((i) => !i.ean).map((i) => i.sku)).then(({ data }) => {
          const mapa = new Map((data || []).map((p) => [String(p.sku), p.ean]));
          for (const i of itens) if (!i.ean) i.ean = mapa.get(String(i.sku)) || '';
          desenharItens();
        });
    }
    corpo.querySelector('#cancelar-novo').addEventListener('click', fechar);

    // ------------------------------------------------- aba Produtos
    const buscaSku = corpo.querySelector('#busca-sku');
    const buscaDescricao = corpo.querySelector('#busca-descricao');
    const buscaCodigoFornecedor = corpo.querySelector('#busca-codigo-fornecedor');
    const tbodyProdutos = corpo.querySelector('#tabela-produtos tbody');
    const infoProdutos = corpo.querySelector('#produtos-info');
    let timerBusca = null;

    async function consultarProdutos() {
      const sku = buscaSku.value.trim();
      const descricao = buscaDescricao.value.trim();
      const codigoFornecedor = buscaCodigoFornecedor.value.trim();
      if (!sku && descricao.length < 3 && !codigoFornecedor) {
        tbodyProdutos.innerHTML = '';
        infoProdutos.textContent = 'Digite o SKU/EAN ou a descrição para consultar.';
        return;
      }
      infoProdutos.textContent = 'Consultando…';
      let produtos;
      if (codigoFornecedor) {
        // Código Interno do Fornecedor fica em preco_tabelado.codigo_fornecedor
        const { data, error } = await sb.from('preco_tabelado')
          .select('codigo_fornecedor, produtos!inner(sku, ean, descricao)')
          .eq('codigo_fornecedor', codigoFornecedor).limit(50);
        if (error) { infoProdutos.textContent = error.message; return; }
        produtos = (data || []).map((r) => ({
          ...r.produtos, codigo_produto_fornecedor: r.codigo_fornecedor,
        }));
      } else {
        if (sku) {
          const { data, error } = await sb.from('produtos')
            .select('sku, ean, descricao').or(`sku.eq.${sku},ean.eq.${sku}`).limit(50);
          if (error) { infoProdutos.textContent = error.message; return; }
          produtos = data || [];
        } else {
          // descrição: primeiro os que começam com o termo, depois palavra inteira
          const [inicio, meio] = await Promise.all([
            sb.from('produtos').select('sku, ean, descricao')
              .ilike('descricao', `${descricao}%`).order('descricao').limit(50),
            sb.from('produtos').select('sku, ean, descricao')
              .ilike('descricao', `% ${descricao}%`).order('descricao').limit(50),
          ]);
          if (inicio.error || meio.error) {
            infoProdutos.textContent = (inicio.error || meio.error).message; return;
          }
          const vistos = new Set();
          produtos = [...(inicio.data || []), ...(meio.data || [])]
            .filter((p) => !vistos.has(p.sku) && vistos.add(p.sku)).slice(0, 50);
        }
      }
      infoProdutos.textContent = produtos.length
        ? `${produtos.length} produto(s) encontrado(s). Informe valor unitário e quantidade e clique em Adicionar.`
        : 'Nenhum produto encontrado.';
      tbodyProdutos.innerHTML = produtos.map((p, idx) => `
        <tr data-i="${idx}">
          <td class="mono">${ui.esc(p.sku || '')}</td>
          <td class="mono">${ui.esc(p.ean || '')}</td>
          <td class="mono">${ui.esc(p.codigo_produto_fornecedor || '')}</td>
          <td>${ui.esc(p.descricao || '')}</td>
          <td><input data-prod="valor" type="number" step="0.01" min="0" value="0" style="width:100px"></td>
          <td><input data-prod="quantidade" type="number" step="0.001" min="0" value="1" style="width:80px"></td>
          <td class="num" data-prod="subtotal">${brl(0)}</td>
          <td><button type="button" class="botao-pequeno" data-adicionar="${idx}">Adicionar</button></td>
        </tr>`).join('');

      for (const tr of tbodyProdutos.querySelectorAll('tr[data-i]')) {
        const atualizarSubtotal = () => {
          const valor = Number(tr.querySelector('[data-prod="valor"]').value) || 0;
          const qtd = Number(tr.querySelector('[data-prod="quantidade"]').value) || 0;
          tr.querySelector('[data-prod="subtotal"]').textContent = brl(valor * qtd);
        };
        tr.querySelector('[data-prod="valor"]').addEventListener('input', atualizarSubtotal);
        tr.querySelector('[data-prod="quantidade"]').addEventListener('input', atualizarSubtotal);
      }
      for (const b of tbodyProdutos.querySelectorAll('[data-adicionar]')) {
        b.addEventListener('click', () => {
          const p = produtos[Number(b.dataset.adicionar)];
          const tr = b.closest('tr');
          const valor = Number(tr.querySelector('[data-prod="valor"]').value) || 0;
          const qtd = Number(tr.querySelector('[data-prod="quantidade"]').value) || 0;
          if (qtd <= 0) { ui.toast('Informe a quantidade.', 'erro'); return; }
          itens.push({
            sku: p.sku, ean: p.ean, codigo_produto_fornecedor: p.codigo_produto_fornecedor || null,
            descricao: p.descricao, quantidade: qtd, unidade: 'UN',
            valor_de_custo_do_fornecedor: valor, tipo: 'COMPRA',
          });
          desenharItens();
          ui.toast(`${p.sku} - ${p.descricao} adicionado ao pedido.`);
        });
      }
    }
    for (const campo of [buscaSku, buscaDescricao, buscaCodigoFornecedor]) {
      campo.addEventListener('input', () => {
        clearTimeout(timerBusca);
        timerBusca = setTimeout(consultarProdutos, 400);
      });
    }

    corpo.querySelector('#form-novo').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const d = ui.dadosDoForm(ev.target);
      const codigo = String(d.fornecedor_codigo || '').trim();
      const soDigitos = (v) => String(v || '').replace(/\D/g, '');
      const fornecedor = fornecedores.find((f) => String(f.codigo_fornecedor) === codigo)
        || fornecedores.find((f) => soDigitos(f.cnpj_cpf) === soDigitos(codigo))
        || fornecedores.find((f) => f.razao_social === String(d.fornecedor_descricao || '').trim());
      if (!fornecedor) { ui.toast('Selecione um fornecedor da lista.', 'erro'); return; }
      if (!d.loja_id) { ui.toast('Selecione a loja.', 'erro'); return; }
      const validos = itens.filter((i) => String(i.descricao || '').trim());
      if (!validos.length) { ui.toast('Adicione pelo menos um item na aba Produtos.', 'erro'); return; }

      const botao = ev.target.querySelector('button[type="submit"]');
      botao.disabled = true;
      botao.textContent = pedidoEditar ? 'Salvando…' : 'Criando…';
      try {
        const dadosPedido = {
          numero: d.numero,
          fornecedor_id: fornecedor.id,
          valor_total: recalcular(),
          data_pedido: d.data_pedido || hoje,
          status: 'gerado',
          recebimento: 'nao',
          observacao: d.observacao || null,
          criado_por: pedidoEditar?.criado_por || ctx.perfil?.id || null,
          loja_id: d.loja_id || null,
          forma_pagamento: d.forma_pagamento || null,
          prazo: d.prazo || null,
          agendamento: d.agendamento ? new Date(d.agendamento).toISOString() : null,
          codigo_auxiliar: d.codigo_auxiliar || null,
          numero_pedido_fornecedor: d.numero_pedido_fornecedor || null,
          link_pedido: d.link_pedido || null,
        };
        let pedido;
        if (pedidoEditar) {
          pedido = await atualizar('pedidos_gerados', pedidoEditar.id, dadosPedido);
          await sb.from('pedido_itens').delete().eq('pedido_id', pedido.id);
        } else {
          pedido = await criar('pedidos_gerados', dadosPedido);
        }
        const { error } = await sb.from('pedido_itens').insert(validos.map((i) => ({
          pedido_id: pedido.id,
          sku: i.sku || null,
          descricao: i.descricao,
          quantidade: Number(i.quantidade) || 0,
          unidade: i.unidade || 'UN',
          valor_de_custo_do_fornecedor: Number(i.valor_de_custo_do_fornecedor) || 0,
          codigo_produto_fornecedor: i.codigo_produto_fornecedor || null,
          tipo: i.tipo === 'BONIF.' ? 'BONIF.' : 'COMPRA',
        })));
        if (error) throw new Error(error.message);
        fechar();
        ui.toast(`Pedido ${pedido.numero} ${pedidoEditar ? 'atualizado' : 'criado'}.`);
        ctx.recarregar();
      } catch (erro) {
        ui.toast(erro.message, 'erro');
        botao.disabled = false;
        botao.textContent = pedidoEditar ? 'Salvar pedido' : 'Criar pedido';
      }
    });
  }

  raiz.querySelector('#novo-pedido')?.addEventListener('click', modalNovo);

  // ------------------------------------------------------------- ações
  raiz.querySelector('#editar')?.addEventListener('click', () => {
    if (selecionado) modalNovo(selecionado);
  });

  raiz.querySelector('#excluir')?.addEventListener('click', async () => {
    if (!selecionado) return;
    if (!window.confirm(`Excluir o pedido ${selecionado.numero}? Os itens também serão removidos.`)) return;
    try {
      await excluir('pedidos_gerados', selecionado.id);
      ui.toast('Pedido excluído.');
      selecionado = null;
      ctx.recarregar();
    } catch (erro) { ui.toast(erro.message, 'erro'); }
  });

  raiz.querySelector('#cancelar-selecao').addEventListener('click', () => {
    selecionado = null;
    desenhar();
  });

  // ------------------------------------------------------------- modais
  function modalItens(p) {
    const itens = p.pedido_itens || [];
    ui.modal({
      titulo: `Itens — ${p.numero}`,
      largura: '760px',
      corpo: itens.length ? `
        <div class="tabela-rolagem"><table>
          <thead><tr><th>SKU</th><th>Descrição</th><th class="num">Qtd</th><th>Un.</th>
            <th class="num">Custo</th><th>TIPO</th><th class="num">Total</th></tr></thead>
          <tbody>
            ${itens.map((i) => `<tr>
              <td class="mono">${ui.esc(i.sku || '')}</td>
              <td>${ui.esc(i.descricao)}</td>
              <td class="num">${num(i.quantidade)}</td>
              <td>${ui.esc(i.unidade || '')}</td>
              <td class="num">${brl(i.valor_de_custo_do_fornecedor)}</td>
              <td>${ui.esc(i.tipo || 'COMPRA')}</td>
              <td class="num">${brl(i.valor_total)}</td>
            </tr>`).join('')}
          </tbody>
          <tfoot><tr><th colspan="6">Total</th><th class="num">${brl(p.valor_total)}</th></tr></tfoot>
        </table></div>` : ui.vazio('Pedido sem itens.'),
    });
  }

  function modalRecebimento(p) {
    const { fechar, corpo } = ui.modal({
      titulo: `Recebimento / NF — ${p.numero}`,
      corpo: `
        ${ui.campoSelect('Recebimento', 'recebimento', RECEBIMENTOS,
          p.recebimento || 'nao', { obrigatorio: true })}
        ${ui.campoTexto('Nota fiscal', 'nota_fiscal', p.nota_fiscal || '', { placeholder: 'número da NF' })}
        <div class="linha-acoes">
          <button type="button" class="botao-primario" id="salvar">Salvar</button>
          <button type="button" id="cancelar">Cancelar</button>
        </div>`,
    });

    corpo.querySelector('#cancelar').addEventListener('click', fechar);
    corpo.querySelector('#salvar').addEventListener('click', async () => {
      const recebimento = corpo.querySelector('[name="recebimento"]').value;
      const nota = corpo.querySelector('[name="nota_fiscal"]').value.trim();
      try {
        await atualizar('pedidos_gerados', p.id, {
          recebimento,
          nota_fiscal: nota || null,
          nota_fiscal_em: nota ? new Date().toISOString() : null,
        });
        fechar();
        ui.toast('Pedido atualizado.');
        ctx.recarregar();
      } catch (erro) { ui.toast(erro.message, 'erro'); }
    });
  }

  async function imprimir(p) {
    try {
      ui.toast('Gerando o HTML do pedido…');
      const itens = p.pedido_itens || [];
      const { data: prods } = await sb.from('produtos').select('sku, ean')
        .in('sku', itens.map((i) => i.sku).filter(Boolean));
      const eanPorSku = new Map((prods || []).map((x) => [String(x.sku), x.ean]));
      const total = itens.reduce((a, i) => a + (Number(i.valor_total) || 0), 0);
      const totalUn = itens.reduce((a, i) => a + (Number(i.quantidade) || 0), 0);
      const numeroExibido = p.codigo_auxiliar || p.numero;
      const linhas = itens.map((i) => `<tr>
<td>${ui.esc(i.codigo_produto_fornecedor || '')}</td>
<td>${ui.esc(eanPorSku.get(String(i.sku)) || '')}</td>
<td>${ui.esc(i.sku || '')}</td>
<td class="desc">${ui.esc(i.descricao || '')}</td>
<td>${ui.esc(i.tipo || 'COMPRA')}</td>
<td>${ui.esc(i.unidade || 'UN')} ${num(i.quantidade)}</td>
<td>${brl(i.valor_de_custo_do_fornecedor)}</td>
<td>${brl(i.valor_total)}</td></tr>`).join('');
      const html = `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ordem de Compra Nº ${ui.esc(numeroExibido)} - Claeck Supermercados</title>
<style>
* { box-sizing: border-box; }
body { font-family: Arial, Helvetica, sans-serif; margin: 0; color: #111; }
.wrap { max-width: 1100px; margin: 0 auto; padding: 16px; }
header { background: #000; color: #fff; padding: 14px 18px; display: flex; align-items: center; gap: 18px; }
.logo { background: #fff; color: #1a3a8a; font-weight: bold; font-size: 22px; line-height: 1.05; padding: 10px 14px; text-align: center; border-radius: 4px; white-space: nowrap; }
.logo small { display: block; font-size: 11px; letter-spacing: 2px; color: #1a7a3a; }
header h1 { margin: 0; font-size: 24px; letter-spacing: 1px; }
.info { display: grid; grid-template-columns: 1fr 1fr; border: 2px solid #000; margin-top: 12px; }
.info div { padding: 10px 14px; border-bottom: 1px solid #999; }
.info div b { display: block; font-size: 12px; color: #444; }
.info div span { font-size: 16px; font-weight: bold; }
.meta { display: flex; gap: 12px; margin-top: 12px; }
.meta .box { border: 2px solid #000; padding: 8px 14px; }
.meta .box b { display: block; font-size: 12px; color: #444; }
.meta .box span { font-size: 18px; font-weight: bold; }
table { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 14px; }
th { background: #000; color: #fff; padding: 8px 6px; text-align: left; font-size: 12px; }
th.sub { background: #f5e6b8; color: #000; }
td { border: 1px solid #999; padding: 7px 6px; vertical-align: top; }
td.num { text-align: right; }
tfoot td { font-weight: bold; background: #f5e6b8; }
footer { margin-top: 24px; font-size: 12px; color: #555; }
</style></head><body><div class="wrap">
<header><div class="logo">Claeck<small>SUPERMERCADOS</small></div>
<h1>PEDIDO DE COMPRA CLAECK SUPERMERCADOS</h1></header>
<div class="info">
<div><b>LOJA</b><span>${ui.esc(p.loja_id ? nomeLoja(p.loja_id) : '')}</span></div>
<div><b>FORNECEDOR</b><span>${ui.esc(p.fornecedores?.razao_social || '')}</span></div>
<div><b>FORMA DE PAGAMENTO</b><span>${ui.esc([p.forma_pagamento, p.prazo].filter(Boolean).join(' - '))}</span></div>
<div><b>OBS. GERAIS</b><span>${ui.esc(p.observacao || '')}</span></div>
</div>
<div class="meta">
<div class="box"><b>DATA PEDIDO</b><span>${ui.dataBR(p.data_pedido)}</span></div>
<div class="box"><b>Nº PEDIDO</b><span>${ui.esc(numeroExibido)}</span></div>
</div>
<table><thead>
<tr><th colspan="3">CÓDIGOS</th><th rowspan="2">DESCRIÇÃO DO PRODUTO</th>
<th rowspan="2">TIPO</th><th rowspan="2">UNIDADE / QUANTIDADE</th><th rowspan="2">CUSTO COM IMPOSTO</th>
<th rowspan="2">TOTAL</th></tr>
<tr><th class="sub">CÓDIGO INTERNO FORNECEDOR</th><th class="sub">EAN</th>
<th class="sub">CÓDIGO INTERNO CLAECK</th></tr>
</thead><tbody>${linhas}</tbody>
<tfoot><tr><td colspan="5">TOTAL</td><td>${num(totalUn)} unidades</td><td></td>
<td class="num">${brl(total)}</td></tr></tfoot></table>
<footer>Ordem de Compra Nº ${ui.esc(numeroExibido)} - Claeck Supermercados</footer>
</div></body></html>`;
      const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
      window.open(url, '_blank');
    } catch (e) {
      ui.toast(e.message || 'Não foi possível gerar o pedido.', 'erro');
    }
  }

  desenhar();
}
