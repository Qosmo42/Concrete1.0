import { Controller, Get, NotFoundException, Param, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Public } from '../common/auth.types.js';
import { normalizeEntryChannel, sanitizeSafeHttpUrl } from '../lib/chat-page-config.js';
import { ChatPageService } from './chat-page.service.js';

@Public()
@Controller()
export class ChatPageController {
  constructor(private readonly chatPageService: ChatPageService) {}

  private extractOrigin(req: Request): string {
    const proto =
      String(req.headers['x-forwarded-proto'] || req.protocol || 'http')
        .split(',')[0]
        .trim() === 'https'
        ? 'https'
        : 'http';
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '127.0.0.1:8788')
      .split(',')[0]
      .trim();
    return `${proto}://${host}`;
  }

  async renderStandalonePage(params: {
    siteKey: string;
    req: Request;
    res: Response;
    mode: 'platform_path' | 'custom_domain';
    query: {
      from?: string;
      title?: string;
      vid?: string;
      entry?: string;
      q?: string;
      ticket?: string;
    };
  }) {
    const { siteKey, req, res, mode, query } = params;
    const origin = this.extractOrigin(req);
    const loaded = await this.chatPageService.loadSiteForChatPage(siteKey, origin);
    if (!loaded) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      throw new NotFoundException('Site not found');
    }

    const { site, platform } = loaded;
    const cfg = site.chatPageConfig;

    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');

    if (site.status === 'paused') {
      res.status(503).type('text/html; charset=utf-8').send(
        this.chatPageService.renderUnavailableHtml({
          title: `${site.name} - 客服暂休`,
          heading: `${site.name}在线客服当前暂休`,
          message: '当前站点在线咨询服务已暂停，请稍后再试或直接拨打官方服务热线联系我们。',
          brandColor: cfg.headerColor || site.themeColor,
          hotline: cfg.hotlinePhone,
        }),
      );
      return;
    }

    if (!cfg.enabled) {
      res.status(404).type('text/html; charset=utf-8').send(
        this.chatPageService.renderUnavailableHtml({
          title: `${site.name} - 独立对话页未开启`,
          heading: '独立对话页尚未开启',
          message: '该站点暂未开放独立客服对话页面，请返回官网通过悬浮客服联系我们。',
          brandColor: cfg.headerColor || site.themeColor,
          hotline: cfg.hotlinePhone,
        }),
      );
      return;
    }

    // Handle platform path restrictions & forcePrimaryDomain (preserving all query context)
    if (mode === 'platform_path') {
      const hasPrimary = Boolean(site.primaryChatDomain);
      if (hasPrimary && (cfg.forcePrimaryDomain || !cfg.allowPlatformPathAccess)) {
        const primary = site.primaryChatDomain!;
        const qs = new URLSearchParams();
        if (query.from) qs.set('from', query.from);
        if (query.title) qs.set('title', query.title);
        if (query.vid) qs.set('vid', query.vid);
        if (query.entry) qs.set('entry', query.entry);
        if (query.q) qs.set('q', query.q);
        if (query.ticket) qs.set('ticket', query.ticket);
        const target = `${primary.protocol}://${primary.domain}/${qs.toString() ? `?${qs.toString()}` : ''}`;
        res.redirect(302, target);
        return;
      }
      if (!cfg.allowPlatformPathAccess) {
        res.status(404).type('text/html; charset=utf-8').send(
          this.chatPageService.renderUnavailableHtml({
            title: `${site.name} - 页面不可访问`,
            heading: '请通过专属客服域名访问',
            message: '该站点已关闭默认路径访问，请通过官方指定客服入口进入。',
            brandColor: cfg.headerColor || site.themeColor,
            hotline: cfg.hotlinePhone,
          }),
        );
        return;
      }
    }

    // Consume one-time handoff ticket if provided (for HMAC logged-in user or widget popout continuation)
    const ticketData = await this.chatPageService.consumeHandoffTicket(query.ticket, site.siteKey);
    const hadTicket = Boolean(query.ticket);

    const referer = typeof req.headers.referer === 'string' ? req.headers.referer : '';
    const rawFrom = ticketData?.fromUrl || query.from || referer;
    const fromUrl = sanitizeSafeHttpUrl(rawFrom);
    const fromTitle = ticketData?.fromTitle || query.title || '';
    const initialVisitorUid = ticketData?.visitorUid || query.vid || '';
    const prefill = ticketData?.prefill || query.q || '';
    const entryChannel = ticketData?.entryChannel
      ? normalizeEntryChannel(ticketData.entryChannel)
      : query.entry
        ? normalizeEntryChannel(query.entry)
        : 'standalone_direct';

    let handoffConversation: Awaited<
      ReturnType<ChatPageService['loadHandoffConversation']>
    > = null;
    if (ticketData?.conversationId) {
      handoffConversation = await this.chatPageService.loadHandoffConversation(
        site.id,
        site.siteKey,
        ticketData.conversationId,
        ticketData.visitorUid,
      );
    }

    const handoffUser =
      ticketData && (ticketData.externalUserId || ticketData.visitorName || ticketData.visitorEmail)
        ? {
            externalUserId: ticketData.externalUserId,
            name: ticketData.visitorName,
            email: ticketData.visitorEmail,
            hmacVerified: Boolean(ticketData.hmacVerified),
            authToken:
              ticketData.hmacVerified && ticketData.externalUserId
                ? this.chatPageService.signHandoffAuthToken(site.siteKey, ticketData.externalUserId)
                : undefined,
          }
        : null;

    const html = this.chatPageService.renderChatPageHtml({
      site,
      platform,
      apiBase: `${origin}/api/v1`,
      fromUrl,
      fromTitle,
      initialVisitorUid,
      entryChannel,
      prefill,
      handoffConversation,
      handoffUser,
      hadTicket,
    });

    res.status(200).type('text/html; charset=utf-8').send(html);
  }

  @Get('chat/:siteKey')
  async renderPlatformChatPage(
    @Param('siteKey') siteKey: string,
    @Req() req: Request,
    @Res() res: Response,
    @Query('from') from?: string,
    @Query('title') title?: string,
    @Query('vid') vid?: string,
    @Query('entry') entry?: string,
    @Query('q') q?: string,
    @Query('ticket') ticket?: string,
  ) {
    return this.renderStandalonePage({
      siteKey,
      req,
      res,
      mode: 'platform_path',
      query: { from, title, vid, entry, q, ticket },
    });
  }
}
