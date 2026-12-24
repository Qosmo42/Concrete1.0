import { Controller, Get, NotFoundException, Param, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Public } from '../common/auth.types.js';
import {
  FaqPortalRenderService,
  type PortalRenderOutcome,
  type PortalRequestMeta,
} from './faq-portal-render.service.js';
import { ChatPageService } from './chat-page.service.js';
import { ChatPageController } from './chat-page.controller.js';

function extractReqMeta(
  req: Request,
  mode: 'custom_domain' | 'site_path' | 'global_hub',
): PortalRequestMeta {
  const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  const protocol: 'http' | 'https' = rawProto === 'https' ? 'https' : 'http';
  const host = String(req.headers['x-forwarded-host'] || req.headers['host'] || '127.0.0.1:8788')
    .split(',')[0]
    .trim();
  const [rawPath, rawQs = ''] = (req.originalUrl || req.url || '/').split('?');
  const normalizedPath = mode === 'custom_domain' ? rawPath.replace(/^\/_portal(?=\/|$)/, '') || '/' : rawPath;
  return {
    mode,
    host,
    protocol,
    requestPath: normalizedPath,
    queryString: rawQs,
  };
}

function sendOutcome(res: Response, outcome: PortalRenderOutcome) {
  if (outcome.kind === 'redirect') {
    res.setHeader('Cache-Control', 'no-cache');
    return res.redirect(outcome.status, outcome.location);
  }
  if (outcome.kind === 'not_found') {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    throw new NotFoundException(outcome.message || 'FAQ page not found');
  }
  res.status(outcome.status);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  if (outcome.noindex) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  }
  return res.send(outcome.html);
}

@Public()
@Controller()
export class FaqPublicController {
  constructor(
    private readonly portalRender: FaqPortalRenderService,
    private readonly chatPageService: ChatPageService,
    private readonly chatPageController: ChatPageController,
  ) {}

  // =========================================================================
  // 1. Default System Path Mode (/faq, /faq/site/:siteKey/*, /faq/p/:slug)
  // =========================================================================

  @Get('faq')
  async renderGlobalHome(
    @Req() req: Request,
    @Res() res: Response,
    @Query('q') q?: string,
    @Query('category') category?: string,
    @Query('tag') tag?: string,
    @Query('sort') sort?: string,
    @Query('page') page?: string,
  ) {
    const reqMeta = extractReqMeta(req, 'global_hub');
    const platform = await this.portalRender.getPlatformSettings();
    const allSites = await this.portalRender.loadAllSites(platform);
    // Keep compatibility with legacy /faq?q=... or /faq?category=... links
    if (q || category || tag || sort || page) {
      const out = await this.portalRender.renderList(reqMeta, null, platform, allSites, {
        q,
        category,
        tag,
        sort,
        page: page ? Number(page) : 1,
      });
      return sendOutcome(res, out);
    }
    const out = await this.portalRender.renderHome(reqMeta, null, platform, allSites);
    return sendOutcome(res, out);
  }

  @Get('faq/list')
  async renderGlobalList(
    @Req() req: Request,
    @Res() res: Response,
    @Query('q') q?: string,
    @Query('category') category?: string,
    @Query('tag') tag?: string,
    @Query('sort') sort?: string,
    @Query('page') page?: string,
  ) {
    const reqMeta = extractReqMeta(req, 'global_hub');
    const platform = await this.portalRender.getPlatformSettings();
    const allSites = await this.portalRender.loadAllSites(platform);
    const out = await this.portalRender.renderList(reqMeta, null, platform, allSites, {
      q,
      category,
      tag,
      sort,
      page: page ? Number(page) : 1,
    });
    return sendOutcome(res, out);
  }

  @Get('faq/category/:category')
  async renderGlobalCategory(
    @Param('category') category: string,
    @Req() req: Request,
    @Res() res: Response,
    @Query('q') q?: string,
    @Query('sort') sort?: string,
    @Query('page') page?: string,
  ) {
    const reqMeta = extractReqMeta(req, 'global_hub');
    const platform = await this.portalRender.getPlatformSettings();
    const allSites = await this.portalRender.loadAllSites(platform);
    const out = await this.portalRender.renderList(reqMeta, null, platform, allSites, {
      category,
      q,
      sort,
      page: page ? Number(page) : 1,
    });
    return sendOutcome(res, out);
  }

  @Get('faq/tag/:tag')
  async renderGlobalTag(
    @Param('tag') tag: string,
    @Req() req: Request,
    @Res() res: Response,
    @Query('q') q?: string,
    @Query('sort') sort?: string,
    @Query('page') page?: string,
  ) {
    const reqMeta = extractReqMeta(req, 'global_hub');
    const platform = await this.portalRender.getPlatformSettings();
    const allSites = await this.portalRender.loadAllSites(platform);
    const out = await this.portalRender.renderList(reqMeta, null, platform, allSites, {
      tag,
      q,
      sort,
      page: page ? Number(page) : 1,
    });
    return sendOutcome(res, out);
  }

  @Get('faq/site/:siteKey')
  async renderSiteHome(
    @Param('siteKey') siteKey: string,
    @Req() req: Request,
    @Res() res: Response,
    @Query('q') q?: string,
    @Query('category') category?: string,
    @Query('tag') tag?: string,
    @Query('sort') sort?: string,
    @Query('page') page?: string,
  ) {
    const reqMeta = extractReqMeta(req, 'site_path');
    const platform = await this.portalRender.getPlatformSettings();
    const allSites = await this.portalRender.loadAllSites(platform);
    const site = allSites.find((s) => s.siteKey === siteKey);
    if (!site) throw new NotFoundException('Site not found');

    if (q || category || tag || sort || page) {
      const out = await this.portalRender.renderList(reqMeta, site, platform, allSites, {
        q,
        category,
        tag,
        sort,
        page: page ? Number(page) : 1,
      });
      return sendOutcome(res, out);
    }
    const out = await this.portalRender.renderHome(reqMeta, site, platform, allSites);
    return sendOutcome(res, out);
  }

  @Get('faq/site/:siteKey/list')
  async renderSiteList(
    @Param('siteKey') siteKey: string,
    @Req() req: Request,
    @Res() res: Response,
    @Query('q') q?: string,
    @Query('category') category?: string,
    @Query('tag') tag?: string,
    @Query('sort') sort?: string,
    @Query('page') page?: string,
  ) {
    const reqMeta = extractReqMeta(req, 'site_path');
    const platform = await this.portalRender.getPlatformSettings();
    const allSites = await this.portalRender.loadAllSites(platform);
    const site = allSites.find((s) => s.siteKey === siteKey);
    if (!site) throw new NotFoundException('Site not found');
    const out = await this.portalRender.renderList(reqMeta, site, platform, allSites, {
      q,
      category,
      tag,
      sort,
      page: page ? Number(page) : 1,
    });
    return sendOutcome(res, out);
  }

  @Get('faq/site/:siteKey/category/:category')
  async renderSiteCategory(
    @Param('siteKey') siteKey: string,
    @Param('category') category: string,
    @Req() req: Request,
    @Res() res: Response,
    @Query('q') q?: string,
    @Query('sort') sort?: string,
    @Query('page') page?: string,
  ) {
    const reqMeta = extractReqMeta(req, 'site_path');
    const platform = await this.portalRender.getPlatformSettings();
    const allSites = await this.portalRender.loadAllSites(platform);
    const site = allSites.find((s) => s.siteKey === siteKey);
    if (!site) throw new NotFoundException('Site not found');
    const out = await this.portalRender.renderList(reqMeta, site, platform, allSites, {
      category,
      q,
      sort,
      page: page ? Number(page) : 1,
    });
    return sendOutcome(res, out);
  }

  @Get('faq/site/:siteKey/tag/:tag')
  async renderSiteTag(
    @Param('siteKey') siteKey: string,
    @Param('tag') tag: string,
    @Req() req: Request,
    @Res() res: Response,
    @Query('q') q?: string,
    @Query('sort') sort?: string,
    @Query('page') page?: string,
  ) {
    const reqMeta = extractReqMeta(req, 'site_path');
    const platform = await this.portalRender.getPlatformSettings();
    const allSites = await this.portalRender.loadAllSites(platform);
    const site = allSites.find((s) => s.siteKey === siteKey);
    if (!site) throw new NotFoundException('Site not found');
    const out = await this.portalRender.renderList(reqMeta, site, platform, allSites, {
      tag,
      q,
      sort,
      page: page ? Number(page) : 1,
    });
    return sendOutcome(res, out);
  }

  @Get('faq/site/:siteKey/p/:slug')
  async renderSiteDetail(
    @Param('siteKey') siteKey: string,
    @Param('slug') slug: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const reqMeta = extractReqMeta(req, 'site_path');
    const platform = await this.portalRender.getPlatformSettings();
    const allSites = await this.portalRender.loadAllSites(platform);
    const site = allSites.find((s) => s.siteKey === siteKey);
    if (!site) throw new NotFoundException('Site not found');
    const out = await this.portalRender.renderDetail(reqMeta, site, slug, platform, allSites, {
      incrementViews: true,
    });
    return sendOutcome(res, out);
  }

  @Get('faq/site/:siteKey/sitemap.xml')
  async renderSiteSitemap(
    @Param('siteKey') siteKey: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const reqMeta = extractReqMeta(req, 'site_path');
    const platform = await this.portalRender.getPlatformSettings();
    const allSites = await this.portalRender.loadAllSites(platform);
    const site = allSites.find((s) => s.siteKey === siteKey);
    if (!site) throw new NotFoundException('Site not found');
    const result = await this.portalRender.renderSitemapXml(reqMeta, site, platform);
    if (result.status !== 200) return res.status(result.status).send('Not Found');
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    return res.send(result.xml);
  }

  @Get('faq/p/:slug')
  async renderLegacyDetail(@Param('slug') slug: string, @Req() req: Request, @Res() res: Response) {
    const reqMeta = extractReqMeta(req, 'global_hub');
    const platform = await this.portalRender.getPlatformSettings();
    const allSites = await this.portalRender.loadAllSites(platform);
    const out = await this.portalRender.renderDetail(reqMeta, null, slug, platform, allSites, {
      incrementViews: true,
    });
    return sendOutcome(res, out);
  }

  @Get('sitemap-faq.xml')
  async renderGlobalSitemap(@Req() req: Request, @Res() res: Response) {
    const reqMeta = extractReqMeta(req, 'global_hub');
    const platform = await this.portalRender.getPlatformSettings();
    const result = await this.portalRender.renderSitemapXml(reqMeta, null, platform);
    if (result.status !== 200) return res.status(result.status).send('Not Found');
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    return res.send(result.xml);
  }

  // =========================================================================
  // 2. Custom Domain Portal Mode (Nginx @faq_portal -> /_portal/*)
  // =========================================================================

  private async resolveCustomDomainOrThrow(req: Request) {
    const reqMeta = extractReqMeta(req, 'custom_domain');
    const resolved = await this.portalRender.resolveSiteByHost(reqMeta.host);
    if (!resolved) {
      throw new NotFoundException('No FAQ site bound to this domain');
    }
    const allSites = await this.portalRender.loadAllSites(resolved.platform);
    return { reqMeta, ...resolved, allSites };
  }

  @Get('_portal')
  async renderDomainHome(
    @Req() req: Request,
    @Res() res: Response,
    @Query('q') q?: string,
    @Query('category') category?: string,
    @Query('tag') tag?: string,
    @Query('sort') sort?: string,
    @Query('page') page?: string,
    @Query('from') from?: string,
    @Query('title') title?: string,
    @Query('vid') vid?: string,
    @Query('entry') entry?: string,
    @Query('ticket') ticket?: string,
  ) {
    const host = String(req.headers['x-forwarded-host'] || req.headers['host'] || '')
      .split(',')[0]
      .trim();
    const chatMatch = await this.chatPageService.resolveSiteByChatHost(host);
    if (chatMatch) {
      return this.chatPageController.renderStandalonePage({
        siteKey: chatMatch.siteKey,
        req,
        res,
        mode: 'custom_domain',
        query: { from, title, vid, entry, q, ticket },
      });
    }
    const { reqMeta, site, platform, allSites } = await this.resolveCustomDomainOrThrow(req);
    if (q || category || tag || sort || page) {
      const out = await this.portalRender.renderList(reqMeta, site, platform, allSites, {
        q,
        category,
        tag,
        sort,
        page: page ? Number(page) : 1,
      });
      return sendOutcome(res, out);
    }
    const out = await this.portalRender.renderHome(reqMeta, site, platform, allSites);
    return sendOutcome(res, out);
  }

  @Get('_portal/list')
  async renderDomainList(
    @Req() req: Request,
    @Res() res: Response,
    @Query('q') q?: string,
    @Query('category') category?: string,
    @Query('tag') tag?: string,
    @Query('sort') sort?: string,
    @Query('page') page?: string,
  ) {
    const { reqMeta, site, platform, allSites } = await this.resolveCustomDomainOrThrow(req);
    const out = await this.portalRender.renderList(reqMeta, site, platform, allSites, {
      q,
      category,
      tag,
      sort,
      page: page ? Number(page) : 1,
    });
    return sendOutcome(res, out);
  }

  @Get('_portal/category/:category')
  async renderDomainCategory(
    @Param('category') category: string,
    @Req() req: Request,
    @Res() res: Response,
    @Query('q') q?: string,
    @Query('sort') sort?: string,
    @Query('page') page?: string,
  ) {
    const { reqMeta, site, platform, allSites } = await this.resolveCustomDomainOrThrow(req);
    const out = await this.portalRender.renderList(reqMeta, site, platform, allSites, {
      category,
      q,
      sort,
      page: page ? Number(page) : 1,
    });
    return sendOutcome(res, out);
  }

  @Get('_portal/tag/:tag')
  async renderDomainTag(
    @Param('tag') tag: string,
    @Req() req: Request,
    @Res() res: Response,
    @Query('q') q?: string,
    @Query('sort') sort?: string,
    @Query('page') page?: string,
  ) {
    const { reqMeta, site, platform, allSites } = await this.resolveCustomDomainOrThrow(req);
    const out = await this.portalRender.renderList(reqMeta, site, platform, allSites, {
      tag,
      q,
      sort,
      page: page ? Number(page) : 1,
    });
    return sendOutcome(res, out);
  }

  @Get('_portal/p/:slug')
  async renderDomainDetail(@Param('slug') slug: string, @Req() req: Request, @Res() res: Response) {
    const { reqMeta, site, platform, allSites } = await this.resolveCustomDomainOrThrow(req);
    const out = await this.portalRender.renderDetail(reqMeta, site, slug, platform, allSites, {
      incrementViews: true,
    });
    return sendOutcome(res, out);
  }

  @Get('_portal/faq/p/:slug')
  async redirectLegacyDomainDetail(@Param('slug') slug: string, @Res() res: Response) {
    return res.redirect(301, `/p/${encodeURIComponent(slug)}`);
  }

  @Get('_portal/sitemap.xml')
  async renderDomainSitemap(@Req() req: Request, @Res() res: Response) {
    const { reqMeta, site, platform } = await this.resolveCustomDomainOrThrow(req);
    const result = await this.portalRender.renderSitemapXml(reqMeta, site, platform);
    if (result.status !== 200) return res.status(result.status).send('Not Found');
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    return res.send(result.xml);
  }

  @Get('_portal/robots.txt')
  async renderDomainRobots(@Req() req: Request, @Res() res: Response) {
    const host = String(req.headers['x-forwarded-host'] || req.headers['host'] || '')
      .split(',')[0]
      .trim();
    const chatMatch = await this.chatPageService.resolveSiteByChatHost(host);
    if (chatMatch) {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      return res.send('User-agent: *\nDisallow: /\n');
    }
    const { reqMeta, site, platform } = await this.resolveCustomDomainOrThrow(req);
    const txt = this.portalRender.renderRobotsTxt(reqMeta, site, platform);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.send(txt);
  }

  @Get('_portal/llms.txt')
  async renderDomainLlms(@Req() req: Request, @Res() res: Response) {
    const { reqMeta, site, platform } = await this.resolveCustomDomainOrThrow(req);
    const result = await this.portalRender.renderLlmsTxt(reqMeta, site, platform);
    if (result.status !== 200) return res.status(result.status).send('Not Found');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.send(result.text);
  }

  @Get('_portal/*path')
  async handleDomainFallback(@Req() req: Request, @Res() res: Response) {
    const host = String(req.headers['x-forwarded-host'] || req.headers['host'] || '')
      .split(',')[0]
      .trim();
    const chatMatch = await this.chatPageService.resolveSiteByChatHost(host);
    if (chatMatch) {
      const [rawPath, rawQs = ''] = (req.originalUrl || req.url || '/').split('?');
      const subPath = rawPath.replace(/^\/_portal(?=\/|$)/, '') || '/';
      if (subPath === '/favicon.ico') {
        return res.status(204).end();
      }
      return res.redirect(302, rawQs ? `/?${rawQs}` : '/');
    }
    const { reqMeta, site, platform } = await this.resolveCustomDomainOrThrow(req);
    const blocked = this.portalRender.evaluateAccess(reqMeta, platform, site, reqMeta.requestPath);
    if (blocked) return sendOutcome(res, blocked);
    throw new NotFoundException('Page not found on FAQ portal');
  }
}
