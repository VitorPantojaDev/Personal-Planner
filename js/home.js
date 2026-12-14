// Se NÃO existir sessão válida, volta para o login.
// Isso protege a home de ser acessada sem estar autenticado.
async function protegerPagina() {
    const { data } = await supabaseClient.auth.getSession();

    if (!data.session) {
        window.location.href = "index.html";
        return;
    }

    document.getElementById("email-usuario").textContent =
        "Logado como: " + data.session.user.email;
}
protegerPagina();

// Lista de contatos carregada uma vez, pra preencher o seletor
let contatosCache = [];
async function carregarContatosParaSelecao() {
    const { data, error } = await supabaseClient.from("contatos").select("id, nome").order("nome");
    if (error) return;
    contatosCache = data;

    const select = document.getElementById("compromisso-contato");
    data.forEach((contato) => {
        const option = document.createElement("option");
        option.value = contato.id;
        option.textContent = contato.nome;
        select.appendChild(option);
    });
}
carregarContatosParaSelecao();

// ---------------------------------------------------------------
// Estado da agenda: qual visão está ativa (dia/semana/mes) e qual
// data serve de referência para essa visão.
// ---------------------------------------------------------------
let visaoAtual = "dia";
let dataAtual = new Date();
dataAtual.setHours(0, 0, 0, 0);

// Guarda os compromissos carregados em memória, para poder
// reabrir o formulário de edição sem precisar consultar o banco de novo.
let compromissosCache = [];

const agendaContainerEl = document.getElementById("agenda-container");
const rotuloDataEl = document.getElementById("rotulo-data");
const formularioEl = document.getElementById("formulario-compromisso");
const formEl = document.getElementById("form-compromisso");
const formTituloEl = document.getElementById("form-titulo");
const mensagemErroFormEl = document.getElementById("mensagem-erro-form");
const pesquisaInputEl = document.getElementById("pesquisa-input");
const resultadosPesquisaEl = document.getElementById("resultados-pesquisa");
const btnLimparPesquisaEl = document.getElementById("btn-limpar-pesquisa");
let timeoutPesquisa = null;

pesquisaInputEl.addEventListener("input", () => {
    clearTimeout(timeoutPesquisa);
    const termo = pesquisaInputEl.value.trim();

    if (!termo) {
        limparPesquisa();
        return;
    }

    btnLimparPesquisaEl.style.display = "inline-block";
    timeoutPesquisa = setTimeout(() => executarPesquisa(termo), 300);
});

btnLimparPesquisaEl.addEventListener("click", limparPesquisa);

function limparPesquisa() {
    pesquisaInputEl.value = "";
    btnLimparPesquisaEl.style.display = "none";
    resultadosPesquisaEl.classList.add("oculto");
    resultadosPesquisaEl.innerHTML = "";
    document.getElementById("controles-agenda").classList.remove("oculto");
    agendaContainerEl.classList.remove("oculto");
}

async function executarPesquisa(termo) {
    const { data: compromissosEncontrados, error } = await supabaseClient
        .from("compromissos")
        .select("*")
        .ilike("titulo", `%${termo}%`)
        .order("data", { ascending: true });

    if (error) {
        console.log(error);
        return;
    }

    const tarefasEncontradas = tarefasCache.filter((t) =>
        t.titulo.toLowerCase().includes(termo.toLowerCase())
    );

    document.getElementById("controles-agenda").classList.add("oculto");
    agendaContainerEl.classList.add("oculto");
    resultadosPesquisaEl.classList.remove("oculto");

    let html = "";

    if (compromissosEncontrados.length > 0) {
        html += "<h3>Compromissos</h3>";
        compromissosEncontrados.forEach((c) => {
            const [ano, mes, dia] = c.data.split("-");
            html += `
                <div class="resultado-pesquisa-item" data-tipo="compromisso" data-data="${c.data}">
                    <strong>${escapeHtml(c.titulo)}</strong> — ${dia}/${mes}/${ano}
                </div>
            `;
        });
    }

    if (tarefasEncontradas.length > 0) {
        html += "<h3>Tarefas</h3>";
        tarefasEncontradas.forEach((t) => {
            html += `<div class="resultado-pesquisa-item">${escapeHtml(t.titulo)}</div>`;
        });
    }

    if (compromissosEncontrados.length === 0 && tarefasEncontradas.length === 0) {
        html = "<p>Nenhum resultado encontrado.</p>";
    }

    resultadosPesquisaEl.innerHTML = html;
}

resultadosPesquisaEl.addEventListener("click", (evento) => {
    const item = evento.target.closest(".resultado-pesquisa-item[data-tipo='compromisso']");
    if (item) {
        const [ano, mes, dia] = item.dataset.data.split("-").map(Number);
        dataAtual = new Date(ano, mes - 1, dia);
        visaoAtual = "dia";
        limparPesquisa();
        renderizarAgenda();
    }
});

// ---------------------------------------------------------------
// Helpers de data. Evitamos toISOString() para não sofrer com o
// deslocamento de fuso horário (ele converte para UTC e pode
// "voltar" um dia dependendo da hora local).
// ---------------------------------------------------------------
function formatarDataISO(date) {
    const ano = date.getFullYear();
    const mes = String(date.getMonth() + 1).padStart(2, "0");
    const dia = String(date.getDate()).padStart(2, "0");
    return `${ano}-${mes}-${dia}`;
}

function formatarHora(hora) {
    return hora ? hora.slice(0, 5) : "";
}

function obterInicioSemana(date) {
    // Semana começando na segunda-feira.
    const d = new Date(date);
    const diaSemana = d.getDay(); // 0=Dom, 1=Seg, ..., 6=Sáb
    const diferenca = diaSemana === 0 ? -6 : 1 - diaSemana;
    d.setDate(d.getDate() + diferenca);
    d.setHours(0, 0, 0, 0);
    return d;
}

function somarDias(date, quantidade) {
    const d = new Date(date);
    d.setDate(d.getDate() + quantidade);
    return d;
}

function agruparPorData(compromissos) {
    const grupos = {};
    compromissos.forEach((c) => {
        if (!grupos[c.data]) grupos[c.data] = [];
        grupos[c.data].push(c);
    });
    return grupos;
}

const NOMES_DIA_SEMANA = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const NOMES_MES = [
    "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
    "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

// ---------------------------------------------------------------
// Controles de visão e navegação
// ---------------------------------------------------------------
document.querySelectorAll(".btn-visao").forEach((botao) => {
    botao.addEventListener("click", () => {
        visaoAtual = botao.dataset.visao;
        renderizarAgenda();
    });
});

document.getElementById("btn-anterior").addEventListener("click", () => {
    navegar(-1);
});

document.getElementById("btn-proximo").addEventListener("click", () => {
    navegar(1);
});

document.getElementById("btn-hoje").addEventListener("click", () => {
    dataAtual = new Date();
    dataAtual.setHours(0, 0, 0, 0);
    renderizarAgenda();
});

function navegar(direcao) {
    if (visaoAtual === "dia") {
        dataAtual = somarDias(dataAtual, direcao);
    } else if (visaoAtual === "semana") {
        dataAtual = somarDias(dataAtual, direcao * 7);
    } else {
        dataAtual = new Date(dataAtual.getFullYear(), dataAtual.getMonth() + direcao, 1);
    }
    renderizarAgenda();
}

// ---------------------------------------------------------------
// Renderização principal: decide qual visão desenhar
// ---------------------------------------------------------------
async function renderizarAgenda() {
    esconderTooltipAgenda();
    document.querySelectorAll(".btn-visao").forEach((botao) => {
        botao.classList.toggle("ativo", botao.dataset.visao === visaoAtual);
    });

    if (visaoAtual === "dia") {
        atualizarRotuloDia();
        await renderizarDia();
    } else if (visaoAtual === "semana") {
        atualizarRotuloSemana();
        await renderizarSemana();
    } else {
        atualizarRotuloMes();
        await renderizarMes();
    }
}

function atualizarRotuloDia() {
    rotuloDataEl.textContent = dataAtual.toLocaleDateString("pt-BR", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
    });
}

function atualizarRotuloSemana() {
    const inicio = obterInicioSemana(dataAtual);
    const fim = somarDias(inicio, 6);
    const mesmoMes = inicio.getMonth() === fim.getMonth();
    if (mesmoMes) {
        rotuloDataEl.textContent = `${inicio.getDate()} – ${fim.getDate()} de ${NOMES_MES[fim.getMonth()]} de ${fim.getFullYear()}`;
    } else {
        rotuloDataEl.textContent = `${inicio.getDate()} de ${NOMES_MES[inicio.getMonth()]} – ${fim.getDate()} de ${NOMES_MES[fim.getMonth()]} de ${fim.getFullYear()}`;
    }
}

function atualizarRotuloMes() {
    rotuloDataEl.textContent = `${NOMES_MES[dataAtual.getMonth()]} de ${dataAtual.getFullYear()}`;
}

// ---------------------------------------------------------------
// Visão: DIA
// ---------------------------------------------------------------
async function renderizarDia() {
    agendaContainerEl.innerHTML = "Carregando...";

    const dataISO = formatarDataISO(dataAtual);

    const { data, error } = await supabaseClient
        .from("compromissos")
        .select("*")
        .eq("data", dataISO)
        .order("hora_inicio", { ascending: true });

    if (error) {
        console.log(error);
        agendaContainerEl.innerHTML = "Erro ao carregar compromissos.";
        return;
    }

    compromissosCache = data;

    if (data.length === 0) {
        agendaContainerEl.innerHTML = '<p class="agenda-vazio">Nenhum compromisso neste dia.</p>';
        return;
    }

    const lista = document.createElement("div");
    lista.id = "lista-compromissos";

    data.forEach((compromisso) => {
        lista.appendChild(criarItemCompromisso(compromisso));
    });

    agendaContainerEl.innerHTML = "";
    agendaContainerEl.appendChild(lista);
}

function criarItemCompromisso(compromisso) {
    const nomeContato = compromisso.contato_id
        ? contatosCache.find((ct) => ct.id === compromisso.contato_id)?.nome
        : null;

    const item = document.createElement("div");
    item.className = "item-compromisso";
    item.innerHTML = `
        <strong>${formatarHora(compromisso.hora_inicio) || "sem horário"}</strong>
        - ${escapeHtml(compromisso.titulo)}
        ${compromisso.categoria ? `<em>(${escapeHtml(compromisso.categoria)})</em>` : ""}
        ${nomeContato ? `<div class="compromisso-contato">Com: ${escapeHtml(nomeContato)}</div>` : ""}
        <button type="button" class="btn-editar" data-id="${compromisso.id}">Editar</button>
        <button type="button" class="btn-excluir" data-id="${compromisso.id}">Excluir</button>
    `;
    return item;
}

// ---------------------------------------------------------------
// Visão: SEMANA
// ---------------------------------------------------------------
async function renderizarSemana() {
    agendaContainerEl.innerHTML = "Carregando...";

    const inicio = obterInicioSemana(dataAtual);
    const fim = somarDias(inicio, 6);

    const { data, error } = await supabaseClient
        .from("compromissos")
        .select("*")
        .gte("data", formatarDataISO(inicio))
        .lte("data", formatarDataISO(fim))
        .order("hora_inicio", { ascending: true });

    if (error) {
        console.log(error);
        agendaContainerEl.innerHTML = "Erro ao carregar compromissos.";
        return;
    }

    compromissosCache = data;
    const porData = agruparPorData(data);
    const hojeISO = formatarDataISO(new Date());

    const grade = document.createElement("div");
    grade.id = "grade-semana";

    for (let i = 0; i < 7; i++) {
        const diaData = somarDias(inicio, i);
        const diaISO = formatarDataISO(diaData);
        const compromissosDoDia = porData[diaISO] || [];

        const coluna = document.createElement("div");
        coluna.className = "coluna-semana";
        coluna.dataset.data = diaISO;
        if (diaISO === hojeISO) coluna.classList.add("coluna-hoje");

        const cabecalho = document.createElement("div");
        cabecalho.className = "cabecalho-coluna-semana";
        cabecalho.textContent = `${NOMES_DIA_SEMANA[i]} ${diaData.getDate()}`;
        coluna.appendChild(cabecalho);

        if (compromissosDoDia.length === 0) {
            const vazio = document.createElement("div");
            vazio.className = "semana-vazio";
            vazio.textContent = "—";
            coluna.appendChild(vazio);
        } else {
            compromissosDoDia.forEach((compromisso) => {
                const item = document.createElement("div");
                item.className = "item-semana";
                item.dataset.id = compromisso.id;
                const tituloCurto = compromisso.titulo.length > 9
                    ? compromisso.titulo.slice(0, 9) + "…"
                    : compromisso.titulo;
                item.innerHTML = escapeHtml(tituloCurto);
                coluna.appendChild(item);
            });

            coluna.addEventListener("mouseenter", () => {
                mostrarTooltipAgenda(coluna, diaData, compromissosDoDia);
            });
            coluna.addEventListener("mouseleave", esconderTooltipAgenda);
        }

        grade.appendChild(coluna);
    }

    agendaContainerEl.innerHTML = "";
    agendaContainerEl.appendChild(grade);
}

// ---------------------------------------------------------------
// Visão: MÊS
// ---------------------------------------------------------------
async function renderizarMes() {
    agendaContainerEl.innerHTML = "Carregando...";

    const ano = dataAtual.getFullYear();
    const mes = dataAtual.getMonth();
    const primeiroDia = new Date(ano, mes, 1);
    const ultimoDia = new Date(ano, mes + 1, 0);

    const { data, error } = await supabaseClient
        .from("compromissos")
        .select("*")
        .gte("data", formatarDataISO(primeiroDia))
        .lte("data", formatarDataISO(ultimoDia));

    if (error) {
        console.log(error);
        agendaContainerEl.innerHTML = "Erro ao carregar compromissos.";
        return;
    }

    compromissosCache = data;
    const porData = agruparPorData(data);
    const hojeISO = formatarDataISO(new Date());

    // Segunda-feira = 0 no nosso layout, então convertemos o getDay() padrão.
    const offsetInicio = (primeiroDia.getDay() + 6) % 7;

    const grade = document.createElement("div");
    grade.id = "grade-mes";

    NOMES_DIA_SEMANA.forEach((nome) => {
        const cabecalho = document.createElement("div");
        cabecalho.className = "cabecalho-coluna-mes";
        cabecalho.textContent = nome;
        grade.appendChild(cabecalho);
    });

    for (let i = 0; i < offsetInicio; i++) {
        const vazio = document.createElement("div");
        vazio.className = "celula-mes celula-mes-vazia";
        grade.appendChild(vazio);
    }

    for (let dia = 1; dia <= ultimoDia.getDate(); dia++) {
        const diaData = new Date(ano, mes, dia);
        const diaISO = formatarDataISO(diaData);
        
        const compromissosDoDia = porData[diaISO] || [];
        const MAX_LINHAS = 3;

        const linhas = compromissosDoDia.slice(0, MAX_LINHAS).map((c) => {
            const t = c.titulo.length > 9 ? c.titulo.slice(0, 9) + "…" : c.titulo;
            return `<span class="resumo-mes">${escapeHtml(t)}</span>`;
        }).join("");

        const restantes = compromissosDoDia.length - MAX_LINHAS;
        const linhaExtra = restantes > 0 ? `<span class="resumo-mes resumo-mes-extra">+${restantes}...</span>` : "";

        const celula = document.createElement("div");
        celula.className = "celula-mes";
        if (diaISO === hojeISO) celula.classList.add("celula-hoje");
        celula.dataset.data = diaISO;

        celula.innerHTML = `
            <span class="numero-dia">${dia}</span>
            ${linhas}
            ${linhaExtra}
        `;

        if (compromissosDoDia.length > 0) {
            celula.addEventListener("mouseenter", () => {
                mostrarTooltipAgenda(celula, diaData, compromissosDoDia);
            });
            celula.addEventListener("mouseleave", esconderTooltipAgenda);
        }

        grade.appendChild(celula);
    }

    agendaContainerEl.innerHTML = "";
    agendaContainerEl.appendChild(grade);
}

// ---------------------------------------------------------------
// Tooltip com todos os compromissos do dia, usado ao passar o mouse
// sobre uma coluna (visão semana) ou uma célula (visão mês).
// ---------------------------------------------------------------
const tooltipAgendaEl = document.createElement("div");
tooltipAgendaEl.id = "tooltip-agenda";
document.body.appendChild(tooltipAgendaEl);

function montarConteudoTooltipAgenda(diaData, compromissosDoDia) {
    const rotuloDia = diaData.toLocaleDateString("pt-BR", {
        weekday: "long",
        day: "numeric",
        month: "long",
    });

    const itens = compromissosDoDia
        .slice()
        .sort((a, b) => (a.hora_inicio || "").localeCompare(b.hora_inicio || ""))
        .map((compromisso) => `
            <div class="tooltip-agenda-item">
                <span class="tooltip-agenda-hora">${formatarHora(compromisso.hora_inicio) || "—"}</span>
                <span class="tooltip-agenda-titulo-item">${escapeHtml(compromisso.titulo)}</span>
            </div>
        `)
        .join("");

    return `<div class="tooltip-agenda-cabecalho">${escapeHtml(rotuloDia)}</div>${itens}`;
}

function posicionarTooltipAgenda(elementoReferencia) {
    const retanguloRef = elementoReferencia.getBoundingClientRect();
    const retanguloTooltip = tooltipAgendaEl.getBoundingClientRect();

    let esquerda = retanguloRef.left + retanguloRef.width / 2 - retanguloTooltip.width / 2;
    let topo = retanguloRef.top - retanguloTooltip.height - 8;

    // Mantém o tooltip dentro da largura visível da tela.
    if (esquerda < 8) esquerda = 8;
    if (esquerda + retanguloTooltip.width > window.innerWidth - 8) {
        esquerda = window.innerWidth - retanguloTooltip.width - 8;
    }
    // Se não houver espaço acima do elemento, mostra abaixo dele.
    if (topo < 8) topo = retanguloRef.bottom + 8;

    tooltipAgendaEl.style.left = `${esquerda}px`;
    tooltipAgendaEl.style.top = `${topo}px`;
}

function mostrarTooltipAgenda(elementoReferencia, diaData, compromissosDoDia) {
    if (!compromissosDoDia || compromissosDoDia.length === 0) return;
    tooltipAgendaEl.innerHTML = montarConteudoTooltipAgenda(diaData, compromissosDoDia);
    tooltipAgendaEl.classList.add("visivel");
    posicionarTooltipAgenda(elementoReferencia);
}

function esconderTooltipAgenda() {
    tooltipAgendaEl.classList.remove("visivel");
}

window.addEventListener("blur", esconderTooltipAgenda);
document.addEventListener("visibilitychange", esconderTooltipAgenda);
window.addEventListener("scroll", esconderTooltipAgenda, { passive: true });

// ---------------------------------------------------------------
// Cliques dentro da agenda (delegação de evento, já que o
// conteúdo é recriado a cada renderização)
// ---------------------------------------------------------------
agendaContainerEl.addEventListener("click", (evento) => {
    // Editar/excluir (visão dia)
    const idEditar = evento.target.closest(".btn-editar")?.dataset.id;
    if (idEditar) {
        const compromisso = compromissosCache.find((c) => c.id === idEditar);
        if (compromisso) abrirFormulario(compromisso);
        return;
    }

    const idExcluir = evento.target.closest(".btn-excluir")?.dataset.id;
    if (idExcluir) {
        excluirCompromisso(idExcluir);
        return;
    }

    // Clique num compromisso na visão semana → abre para editar

    const colunaSemana = evento.target.closest(".coluna-semana");
    if (colunaSemana && !evento.target.closest(".item-semana")) {
        const [ano, mes, dia] = colunaSemana.dataset.data.split("-").map(Number);
        dataAtual = new Date(ano, mes - 1, dia);
        visaoAtual = "dia";
        renderizarAgenda();
        return;
    }
    const itemSemana = evento.target.closest(".item-semana");
    if (itemSemana) {
        const compromisso = compromissosCache.find((c) => c.id === itemSemana.dataset.id);
        if (compromisso) abrirFormulario(compromisso);
        return;
    }

    // Clique num dia na visão mês → pula para a visão dia daquela data
    const celulaMes = evento.target.closest(".celula-mes:not(.celula-mes-vazia)");
    if (celulaMes) {
        const [ano, mes, dia] = celulaMes.dataset.data.split("-").map(Number);
        dataAtual = new Date(ano, mes - 1, dia);
        visaoAtual = "dia";
        renderizarAgenda();
    }
});

// ---------------------------------------------------------------
// Formulário de criar/editar compromisso
// ---------------------------------------------------------------
function abrirFormulario(compromisso = null) {
    mensagemErroFormEl.textContent = "";
    formEl.reset();

    if (compromisso) {
        formTituloEl.textContent = "Editar compromisso";
        document.getElementById("compromisso-id").value = compromisso.id;
        document.getElementById("titulo").value = compromisso.titulo ?? "";
        document.getElementById("descricao").value = compromisso.descricao ?? "";
        document.getElementById("compromisso-contato").value = compromisso.contato_id ?? "";
        document.getElementById("data").value = compromisso.data ?? "";
        document.getElementById("hora_inicio").value = compromisso.hora_inicio ?? "";
        document.getElementById("hora_fim").value = compromisso.hora_fim ?? "";
        document.getElementById("categoria").value = compromisso.categoria ?? "";
        // Repetição só se aplica ao criar; esta ocorrência já existe sozinha.
        document.getElementById("compromisso-recorrencia-linha").style.display = "none";
    } else {
        formTituloEl.textContent = "Novo compromisso";
        document.getElementById("compromisso-id").value = "";
        document.getElementById("compromisso-contato").value = "";
        document.getElementById("compromisso-recorrencia-linha").style.display = "block";
        document.getElementById("repetir-compromisso").checked = false;
        document.getElementById("repetir-opcoes").style.display = "none";
        document.querySelectorAll(".dia-semana-check").forEach((cb) => (cb.checked = false));
        document.getElementById("adicionar-google-agenda").checked = false;
        // Sugere a data que está sendo visualizada como padrão
        document.getElementById("data").value = formatarDataISO(dataAtual);
    }

    formularioEl.style.display = "block";
    formularioEl.scrollIntoView({ behavior: "smooth", block: "center" });
}

function fecharFormulario() {
    formularioEl.style.display = "none";
    formEl.reset();
    mensagemErroFormEl.textContent = "";
}

document.getElementById("btn-novo-compromisso").addEventListener("click", () => {
    abrirFormulario();
});

document.getElementById("btn-cancelar-compromisso").addEventListener("click", () => {
    fecharFormulario();
});

document.getElementById("repetir-compromisso").addEventListener("change", (evento) => {
    document.getElementById("repetir-opcoes").style.display = evento.target.checked ? "block" : "none";

    if (evento.target.checked) {
        // Pré-marca o dia da semana da data já escolhida (ex.: se a data
        // é uma segunda-feira, já marca "Seg" — cobre o caso "toda segunda").
        const dataValor = document.getElementById("data").value;
        if (dataValor) {
            const [ano, mes, dia] = dataValor.split("-").map(Number);
            const diaSemana = new Date(ano, mes - 1, dia).getDay();
            const checkbox = document.querySelector(`.dia-semana-check[value="${diaSemana}"]`);
            if (checkbox) checkbox.checked = true;
        }
    }
});

formEl.addEventListener("submit", async (evento) => {
    const abrirGoogleAgenda = document.getElementById("adicionar-google-agenda").checked;
    const janelaGoogleAgenda = abrirGoogleAgenda ? window.open("", "_blank") : null;
    evento.preventDefault();

    mensagemErroFormEl.textContent = "";

    const id = document.getElementById("compromisso-id").value;
    const repetir = !id && document.getElementById("repetir-compromisso").checked;

    const dadosBase = {
        titulo: document.getElementById("titulo").value,
        descricao: document.getElementById("descricao").value || null,
        hora_inicio: document.getElementById("hora_inicio").value || null,
        hora_fim: document.getElementById("hora_fim").value || null,
        categoria: document.getElementById("categoria").value || null,
        contato_id: document.getElementById("compromisso-contato").value || null,
    };

    let resultado;

    if (id) {
        // Edição: atualiza a linha existente.
        // Não é preciso repetir user_id: a política de UPDATE já garante
        // que só a linha do usuário logado pode ser alterada.
        resultado = await supabaseClient
            .from("compromissos")
            .update({ ...dadosBase, data: document.getElementById("data").value })
            .eq("id", id);
    } else if (repetir) {
        const dataInicialStr = document.getElementById("data").value;
        const dataLimiteStr = document.getElementById("repetir-ate").value;

        const diasSelecionados = Array.from(document.querySelectorAll(".dia-semana-check:checked"))
            .map((cb) => Number(cb.value));

        if (!dataLimiteStr) {
            mensagemErroFormEl.textContent = "Informe até quando repetir.";
            return;
        }
        if (diasSelecionados.length === 0) {
            mensagemErroFormEl.textContent = "Marque ao menos um dia da semana para repetir.";
            return;
        }

        const [anoIni, mesIni, diaIni] = dataInicialStr.split("-").map(Number);
        const [anoFim, mesFim, diaFim] = dataLimiteStr.split("-").map(Number);
        const dataLimite = new Date(anoFim, mesFim - 1, diaFim);

        if (dataLimite < new Date(anoIni, mesIni - 1, diaIni)) {
            mensagemErroFormEl.textContent = "A data limite não pode ser antes da data inicial.";
            return;
        }

        const serieId = crypto.randomUUID();
        const linhas = [];
        let cursor = new Date(anoIni, mesIni - 1, diaIni);

        while (cursor <= dataLimite) {
            if (diasSelecionados.includes(cursor.getDay())) {
                linhas.push({
                    ...dadosBase,
                    data: formatarDataISO(cursor),
                    recorrencia: diasSelecionados.length === 7 ? "diaria" : "semanal",
                    dia_semana: diasSelecionados.join(","),
                    serie_id: serieId,
                });
            }
            cursor = somarDias(cursor, 1);
        }

        resultado = await supabaseClient.from("compromissos").insert(linhas);
    } else {
        // Criação: user_id é preenchido automaticamente pelo banco
        // (coluna com "default auth.uid()" configurada no SQL de setup).
        resultado = await supabaseClient
            .from("compromissos")
            .insert({ ...dadosBase, data: document.getElementById("data").value });
    }

    if (resultado.error) {
        console.log(resultado.error);
        mensagemErroFormEl.textContent = "Erro ao salvar: " + resultado.error.message;
        return;
    }

    fecharFormulario();
    if (janelaGoogleAgenda) {
        const dataParaLink = document.getElementById("data").value;
        janelaGoogleAgenda.location.href = gerarLinkGoogleAgenda({ ...dadosBase, data: dataParaLink });
    }
    renderizarAgenda();
});

// ---------------------------------------------------------------
// Modal: pergunta se, ao excluir um compromisso que faz parte de uma
// repetição, o usuário quer excluir a série inteira ou só esta data.
// Substitui o antigo uso de confirm() (que reaproveitava OK/Cancelar
// de um jeito pouco claro) por um modal com 3 opções explícitas.
// ---------------------------------------------------------------
const modalExcluirSerieEl = document.getElementById("modal-excluir-serie");

function perguntarExclusaoSerie() {
    return new Promise((resolve) => {
        modalExcluirSerieEl.style.display = "flex";

        function finalizar(escolha) {
            modalExcluirSerieEl.style.display = "none";
            document.getElementById("btn-excluir-serie-toda").removeEventListener("click", handlerToda);
            document.getElementById("btn-excluir-serie-uma").removeEventListener("click", handlerUma);
            document.getElementById("btn-excluir-serie-cancelar").removeEventListener("click", handlerCancelar);
            resolve(escolha);
        }

        const handlerToda = () => finalizar("toda");
        const handlerUma = () => finalizar("uma");
        const handlerCancelar = () => finalizar("cancelar");

        document.getElementById("btn-excluir-serie-toda").addEventListener("click", handlerToda);
        document.getElementById("btn-excluir-serie-uma").addEventListener("click", handlerUma);
        document.getElementById("btn-excluir-serie-cancelar").addEventListener("click", handlerCancelar);
    });
}

async function excluirCompromisso(id) {
    const compromisso = compromissosCache.find((c) => c.id === id);

    if (compromisso && compromisso.serie_id) {
        const escolha = await perguntarExclusaoSerie();
        if (escolha === "cancelar") return;

        if (escolha === "toda") {
            const { error } = await supabaseClient
                .from("compromissos")
                .delete()
                .eq("serie_id", compromisso.serie_id);

            if (error) {
                alert("Erro ao excluir: " + error.message);
                return;
            }
            renderizarAgenda();
            return;
        }
        // escolha === "uma" cai aqui embaixo e exclui só esta data.
    } else {
        const confirmar = confirm("Excluir este compromisso?");
        if (!confirmar) return;
    }

    const { error } = await supabaseClient
        .from("compromissos")
        .delete()
        .eq("id", id);

    if (error) {
        console.log(error);
        alert("Erro ao excluir: " + error.message);
        return;
    }

    renderizarAgenda();
}

document.getElementById("btn-sair").addEventListener("click", async () => {
    await supabaseClient.auth.signOut();
    window.location.href = "index.html";
});

document.getElementById("btn-trocar-senha").addEventListener("click", () => {
    document.getElementById("formulario-senha").style.display = "block";
});

document.getElementById("btn-cancelar-senha").addEventListener("click", () => {
    document.getElementById("formulario-senha").style.display = "none";
    document.getElementById("form-trocar-senha").reset();
    document.getElementById("mensagem-senha").textContent = "";
});

document.getElementById("form-trocar-senha").addEventListener("submit", async (evento) => {
    evento.preventDefault();

    const novaSenha = document.getElementById("nova-senha").value;
    const confirmarSenha = document.getElementById("confirmar-senha").value;
    const mensagem = document.getElementById("mensagem-senha");
    mensagem.textContent = "";

    if (novaSenha !== confirmarSenha) {
        mensagem.textContent = "As senhas não coincidem.";
        return;
    }

    const { error } = await supabaseClient.auth.updateUser({ password: novaSenha });

    if (error) {
        mensagem.textContent = "Erro ao trocar senha: " + error.message;
        return;
    }

    mensagem.textContent = "Senha alterada com sucesso!";
    document.getElementById("form-trocar-senha").reset();
});

// ---------------------------------------------------------------
// Backup: baixa um .json com todos os dados do usuário logado,
// como rede de segurança independente do Supabase.
// ---------------------------------------------------------------
document.getElementById("btn-backup").addEventListener("click", baixarBackup);

async function baixarBackup() {
    const btn = document.getElementById("btn-backup");
    const textoOriginal = btn.textContent;
    btn.textContent = "Gerando...";
    btn.disabled = true;

    const tabelas = ["compromissos", "contatos", "pets", "cursos", "sessoes_estudo", "tarefas_semana", 
        "anotacoes", "listas", "lista_itens", "recados",
        "diarios", "diario_registros", "diario_exercicios",
    ];
    const backup = { gerado_em: new Date().toISOString() };

    // As 6 tabelas são buscadas em paralelo (em vez de uma por vez em
    // sequência), o que reduz bastante o tempo de espera do backup.
    const resultados = await Promise.all(
        tabelas.map((tabela) => supabaseClient.from(tabela).select("*"))
    );

    for (let i = 0; i < tabelas.length; i++) {
        const { data, error } = resultados[i];
        if (error) {
            alert(`Erro ao gerar backup (tabela ${tabelas[i]}): ${error.message}`);
            btn.textContent = textoOriginal;
            btn.disabled = false;
            return;
        }
        backup[tabelas[i]] = data;
    }

    const conteudo = JSON.stringify(backup, null, 2);
    const blob = new Blob([conteudo], { type: "application/json" });
    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");
    link.href = url;
    link.download = `personal-planner-backup-${formatarDataISO(new Date())}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);

    btn.textContent = textoOriginal;
    btn.disabled = false;
}

// =================================================================
// TAREFAS DA SEMANA
// Lista de tarefas recorrentes (checklist), sem data fixa de
// compromisso. Cada tarefa guarda a data da última revisão. Toda
// segunda-feira, tarefas não revisadas nesta semana disparam um
// aviso para o usuário renovar ou excluir cada uma.
// =================================================================
let tarefasCache = [];

const listaTarefasEl = document.getElementById("lista-tarefas");
const formNovaTarefaEl = document.getElementById("form-nova-tarefa");
const btnRevisarTarefasEl = document.getElementById("btn-revisar-tarefas");
const badgeRevisarEl = document.getElementById("badge-revisar");
const modalRevisaoEl = document.getElementById("modal-revisao");
const listaRevisaoEl = document.getElementById("lista-revisao");

// Chave usada para não insistir com o modal automático mais de uma
// vez no mesmo dia, caso o usuário só feche sem decidir nada.
const CHAVE_DISPENSA_REVISAO = "revisaoTarefasDispensadaEm";

async function carregarTarefas() {
    listaTarefasEl.innerHTML = "Carregando tarefas...";

    const { data, error } = await supabaseClient
        .from("tarefas_semana")
        .select("*")
        .order("created_at", { ascending: true });

    if (error) {
        console.log(error);
        listaTarefasEl.innerHTML = "Erro ao carregar tarefas.";
        return;
    }

    tarefasCache = data;
    renderizarTarefas();
    atualizarBadgeRevisar();
}

function renderizarTarefas() {
    if (tarefasCache.length === 0) {
        listaTarefasEl.innerHTML = '<p class="agenda-vazio">Nenhuma tarefa cadastrada.</p>';
        return;
    }

    listaTarefasEl.innerHTML = "";

    tarefasCache.forEach((tarefa) => {
        const item = document.createElement("div");
        item.className = "item-tarefa";
        if (tarefa.feita) item.classList.add("tarefa-feita");
        item.dataset.id = tarefa.id;
        item.innerHTML = `
            <label class="tarefa-checkbox-linha">
                <input type="checkbox" class="tarefa-checkbox" ${tarefa.feita ? "checked" : ""}>
                <span class="tarefa-titulo">${escapeHtml(tarefa.titulo)}</span>
            </label>
            <div class="tarefa-acoes">
                <button type="button" class="btn-editar-tarefa" aria-label="Editar">&#9998;</button>
                <button type="button" class="btn-excluir-tarefa" aria-label="Excluir">&times;</button>
            </div>
        `;
        listaTarefasEl.appendChild(item);
    });
}

listaTarefasEl.addEventListener("click", async (evento) => {
    const item = evento.target.closest(".item-tarefa");
    if (!item) return;
    const id = item.dataset.id;
    const tarefa = tarefasCache.find((t) => t.id === id);
    if (!tarefa) return;

    if (evento.target.classList.contains("tarefa-checkbox")) {
        const { error } = await supabaseClient
            .from("tarefas_semana")
            .update({ feita: evento.target.checked })
            .eq("id", id);
        if (error) {
            console.log(error);
            alert("Erro ao atualizar tarefa: " + error.message);
            return;
        }
        tarefa.feita = evento.target.checked;
        item.classList.toggle("tarefa-feita", tarefa.feita);
        return;
    }

    if (evento.target.closest(".btn-editar-tarefa")) {
        const novoTitulo = prompt("Editar tarefa:", tarefa.titulo);
        if (novoTitulo === null || novoTitulo.trim() === "") return;

        const { error } = await supabaseClient
            .from("tarefas_semana")
            .update({ titulo: novoTitulo.trim() })
            .eq("id", id);
        if (error) {
            console.log(error);
            alert("Erro ao editar tarefa: " + error.message);
            return;
        }
        tarefa.titulo = novoTitulo.trim();
        renderizarTarefas();
        return;
    }

    if (evento.target.closest(".btn-excluir-tarefa")) {
        const confirmar = confirm("Excluir esta tarefa?");
        if (!confirmar) return;
        await excluirTarefa(id);
    }
});

async function excluirTarefa(id) {
    const { error } = await supabaseClient
        .from("tarefas_semana")
        .delete()
        .eq("id", id);

    if (error) {
        console.log(error);
        alert("Erro ao excluir tarefa: " + error.message);
        return;
    }

    tarefasCache = tarefasCache.filter((t) => t.id !== id);
    renderizarTarefas();
    atualizarBadgeRevisar();
}

async function renovarTarefa(id) {
    const hojeISO = formatarDataISO(new Date());
    const { error } = await supabaseClient
        .from("tarefas_semana")
        .update({ ultima_revisao: hojeISO })
        .eq("id", id);

    if (error) {
        console.log(error);
        alert("Erro ao renovar tarefa: " + error.message);
        return;
    }

    const tarefa = tarefasCache.find((t) => t.id === id);
    if (tarefa) tarefa.ultima_revisao = hojeISO;
    atualizarBadgeRevisar();
}

formNovaTarefaEl.addEventListener("submit", async (evento) => {
    evento.preventDefault();

    const inputEl = document.getElementById("nova-tarefa-titulo");
    const titulo = inputEl.value.trim();
    if (!titulo) return;

    const { data, error } = await supabaseClient
        .from("tarefas_semana")
        .insert({ titulo })
        .select()
        .single();

    if (error) {
        console.log(error);
        alert("Erro ao criar tarefa: " + error.message);
        return;
    }

    tarefasCache.push(data);
    inputEl.value = "";
    renderizarTarefas();
});

// ---------------------------------------------------------------
// Revisão semanal: tarefas cuja "ultima_revisao" é anterior à
// segunda-feira desta semana estão pendentes de revisão.
// ---------------------------------------------------------------
function tarefasPendentesRevisao() {
    const inicioSemanaISO = formatarDataISO(obterInicioSemana(new Date()));
    return tarefasCache.filter((t) => t.ultima_revisao < inicioSemanaISO);
}

function atualizarBadgeRevisar() {
    const pendentes = tarefasPendentesRevisao();
    if (pendentes.length === 0) {
        btnRevisarTarefasEl.style.display = "none";
        return;
    }
    btnRevisarTarefasEl.style.display = "inline-flex";
    badgeRevisarEl.textContent = pendentes.length;
}

function abrirModalRevisao() {
    const pendentes = tarefasPendentesRevisao();
    if (pendentes.length === 0) return;

    listaRevisaoEl.innerHTML = "";
    pendentes.forEach((tarefa) => {
        const linha = document.createElement("div");
        linha.className = "item-revisao";
        linha.dataset.id = tarefa.id;
        linha.innerHTML = `
            <span class="tarefa-titulo">${escapeHtml(tarefa.titulo)}</span>
            <div class="tarefa-acoes">
                <button type="button" class="btn-renovar-uma">Renovar</button>
                <button type="button" class="btn-excluir-uma">Excluir</button>
            </div>
        `;
        listaRevisaoEl.appendChild(linha);
    });

    modalRevisaoEl.style.display = "flex";
}

function fecharModalRevisao() {
    modalRevisaoEl.style.display = "none";
    localStorage.setItem(CHAVE_DISPENSA_REVISAO, formatarDataISO(new Date()));
}

listaRevisaoEl.addEventListener("click", async (evento) => {
    const linha = evento.target.closest(".item-revisao");
    if (!linha) return;
    const id = linha.dataset.id;

    if (evento.target.classList.contains("btn-renovar-uma")) {
        await renovarTarefa(id);
        linha.remove();
    } else if (evento.target.classList.contains("btn-excluir-uma")) {
        await excluirTarefa(id);
        linha.remove();
    }

    if (listaRevisaoEl.children.length === 0) {
        modalRevisaoEl.style.display = "none";
    }
    atualizarBadgeRevisar();
});

btnRevisarTarefasEl.addEventListener("click", abrirModalRevisao);
document.getElementById("btn-fechar-revisao").addEventListener("click", fecharModalRevisao);

document.getElementById("btn-renovar-todas").addEventListener("click", async () => {
    const pendentes = tarefasPendentesRevisao();
    for (const tarefa of pendentes) {
        await renovarTarefa(tarefa.id);
    }
    listaRevisaoEl.innerHTML = "";
    modalRevisaoEl.style.display = "none";
    atualizarBadgeRevisar();
});

async function verificarAvisoSegundaFeira() {
    const ehSegunda = new Date().getDay() === 1;
    if (!ehSegunda) return;

    const hojeISO = formatarDataISO(new Date());
    const dispensadoHoje = localStorage.getItem(CHAVE_DISPENSA_REVISAO) === hojeISO;
    if (dispensadoHoje) return;

    if (tarefasPendentesRevisao().length > 0) {
        abrirModalRevisao();
    }
}

// ---------------------------------------------------------------
// Popup do próximo compromisso: aparece uma vez por sessão, se
// houver um compromisso de hoje começando dentro da próxima 1 hora.
// ---------------------------------------------------------------
const CHAVE_POPUP_PROXIMO = "popupProximoMostrado";

async function verificarPopupProximoCompromisso() {
    document.body.appendChild(document.getElementById("popup-proximo"));

    if (sessionStorage.getItem(CHAVE_POPUP_PROXIMO)) return;

    const agora = new Date();
    const hojeISO = formatarDataISO(agora);

    const { data, error } = await supabaseClient
        .from("compromissos")
        .select("titulo, hora_inicio")
        .eq("data", hojeISO)
        .not("hora_inicio", "is", null)
        .order("hora_inicio", { ascending: true });

    if (error || !data || data.length === 0) return;

    let compromissoProximo = null;
    let minutosRestantes = null;

    for (const compromisso of data) {
        const [h, m] = compromisso.hora_inicio.slice(0, 5).split(":").map(Number);
        const horarioCompromisso = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate(), h, m);
        const diferencaMin = Math.round((horarioCompromisso - agora) / 60000);

        if (diferencaMin >= 0 && diferencaMin <= 60) {
            compromissoProximo = compromisso;
            minutosRestantes = diferencaMin;
            break;
        }
    }

    if (!compromissoProximo) return;

    document.getElementById("popup-texto").textContent =
        `${compromissoProximo.titulo} em ${minutosRestantes} minuto${minutosRestantes === 1 ? "" : "s"}`;
    document.getElementById("popup-proximo").classList.add("popup-visivel");
    sessionStorage.setItem(CHAVE_POPUP_PROXIMO, "true");
}

document.getElementById("popup-proximo").addEventListener("click", function () {
    this.classList.remove("popup-visivel");
});

// ---------------------------------------------------------------
// Primeira renderização
// ---------------------------------------------------------------
renderizarAgenda();
verificarPopupProximoCompromisso();

(async function iniciarTarefas() {
    await carregarTarefas();
    await verificarAvisoSegundaFeira();
})();

function gerarLinkGoogleAgenda(compromisso) {
    const [ano, mes, dia] = compromisso.data.split("-").map(Number);
    let datas;

    if (compromisso.hora_inicio) {
        const [hIni, mIni] = compromisso.hora_inicio.slice(0, 5).split(":").map(Number);
        const inicioObj = new Date(ano, mes - 1, dia, hIni, mIni);

        let fimObj;
        if (compromisso.hora_fim) {
            const [hFim, mFim] = compromisso.hora_fim.slice(0, 5).split(":").map(Number);
            fimObj = new Date(ano, mes - 1, dia, hFim, mFim);
        } else {
            fimObj = new Date(inicioObj);
            fimObj.setHours(fimObj.getHours() + 1);
        }

        const paraGoogle = (d) => formatarDataISO(d).replaceAll("-", "") + "T" +
            String(d.getHours()).padStart(2, "0") + String(d.getMinutes()).padStart(2, "0") + "00";

        datas = `${paraGoogle(inicioObj)}/${paraGoogle(fimObj)}`;
    } else {
        // sem horário: evento de dia inteiro
        const inicioData = compromisso.data.replaceAll("-", "");
        const fimObj = new Date(ano, mes - 1, dia + 1);
        datas = `${inicioData}/${formatarDataISO(fimObj).replaceAll("-", "")}`;
    }

    const params = new URLSearchParams({
        action: "TEMPLATE",
        text: compromisso.titulo,
        dates: datas,
        details: compromisso.descricao || "",
    });

    return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

// ---------------------------------------------------------------
// Exportar a visão atual (dia, semana ou mês) em texto.
// compromissosCache já vem filtrado pelo período em exibição,
// preenchido pelas funções renderizarDia/renderizarSemana/renderizarMes.
// ---------------------------------------------------------------
document.getElementById("btn-baixar-agenda").addEventListener("click", () => {
    const rotulo = rotuloDataEl.textContent;
    const ordenados = compromissosCache
        .slice()
        .sort((a, b) => (a.data + (a.hora_inicio || "")).localeCompare(b.data + (b.hora_inicio || "")));

    let texto = `Agenda — ${rotulo}\n\n`;

    if (ordenados.length === 0) {
        texto += "Nenhum compromisso neste período.";
    } else {
        ordenados.forEach((c) => {
            const dataFormatada = new Date(c.data + "T00:00:00").toLocaleDateString("pt-BR");
            const horario = c.hora_inicio
                ? `${formatarHora(c.hora_inicio)}${c.hora_fim ? " às " + formatarHora(c.hora_fim) : ""}`
                : "sem horário";

            texto += `${dataFormatada} — ${horario}\n`;
            texto += `${c.titulo}\n`;
            if (c.categoria) texto += `Categoria: ${c.categoria}\n`;
            if (c.descricao) texto += `${c.descricao}\n`;
            texto += "\n";
        });
    }

    const nomeArquivo = rotulo.replace(/[\/\\:]/g, "-");
    baixarArquivo(`agenda - ${nomeArquivo}.txt`, texto.trim(), "text/plain");
});
