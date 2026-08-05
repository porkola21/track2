import { NextResponse, type NextRequest } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Fecha os dias com movimento até anteontem.
 *
 * Ontem fica aberto de propósito: a Meta ainda reprocessa o gasto do dia
 * anterior por algumas horas.
 *
 * Antes esta rotina olhava SÓ para anteontem. Se a Vercel falhasse uma noite,
 * ou se existissem dias anteriores à instalação, aqueles dias nunca fechariam —
 * ficavam abertos para sempre. Agora ela varre tudo o que ficou para trás.
 */
export async function GET(req: NextRequest) {
  if (req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ erro: 'não autorizado' }, { status: 401 });
  }

  /* Trava de montagem.
     Fechar um dia é definitivo. Enquanto você ainda está cadastrando lojas,
     custos e vínculos, os números do dia ainda vão mudar — congelar nessa fase
     grava erro para sempre. Por isso o fechamento só roda quando você diz que
     terminou: crie a variável FECHAMENTO_ATIVO=sim na Vercel.
     Sem ela, os dias ficam abertos e nada é perdido. */
  if (process.env.FECHAMENTO_ATIVO !== 'sim') {
    return NextResponse.json({
      ok: true,
      pulado: 'fechamento desligado',
      como_ligar: 'crie a variável FECHAMENTO_ATIVO=sim na Vercel quando terminar de configurar',
    });
  }

  const d = new Date();
  d.setDate(d.getDate() - 2);
  const limite = d.toISOString().slice(0, 10);

  const sb = supabaseAdmin();

  // dias com movimento até o limite
  const { data: linhas, error: e1 } = await sb.from('v_resultado_dia')
    .select('*').lte('dia', limite).order('dia');
  if (e1) return NextResponse.json({ erro: e1.message }, { status: 500 });

  if (!linhas || linhas.length === 0) {
    return NextResponse.json({ ok: true, fechados: [], nota: 'sem movimento até ' + limite });
  }

  const { data: jaFechados } = await sb.from('fechamento_dia')
    .select('dia').lte('dia', limite);
  const fechados = new Set((jaFechados ?? []).map((f: any) => f.dia as string));

  // agrupa as linhas por dia
  const porDia = new Map<string, any[]>();
  for (const l of linhas) {
    const dia = l.dia as string;
    if (fechados.has(dia)) continue;
    porDia.set(dia, [...(porDia.get(dia) ?? []), l]);
  }

  const feitos: string[] = [];
  const erros: { dia: string; erro: string }[] = [];

  // do mais antigo para o mais novo, com teto para não estourar o tempo
  for (const dia of [...porDia.keys()].sort().slice(0, 60)) {
    const { error } = await sb.from('fechamento_dia')
      .insert({ dia, snapshot: porDia.get(dia) });
    if (error) erros.push({ dia, erro: error.message });
    else feitos.push(dia);
  }

  return NextResponse.json({ ok: erros.length === 0, ate: limite, fechados: feitos, erros });
}
