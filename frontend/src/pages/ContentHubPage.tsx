import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { BookOpen, Download, MessageSquare } from "lucide-react";
import { apiRequest } from "../api/client";
import { Layout } from "../components/Layout";
import { SeoHead } from "../components/SeoHead";
import { useAuth } from "../context/AuthContext";

export function ContentHubPage() {
  const { slug } = useParams();
  const { user } = useAuth();
  const [articles, setArticles] = useState<any[]>([]);
  const [resources, setResources] = useState<any[]>([]);
  const [activeArticle, setActiveArticle] = useState<any>(null);
  const [commentBody, setCommentBody] = useState("");

  const loadAll = () => {
    apiRequest<any[]>("/content/articles").then(setArticles);
    apiRequest<any[]>("/content/resources").then(setResources);
    if (slug) {
      apiRequest(`/content/articles/${slug}`).then(setActiveArticle);
    } else {
      setActiveArticle(null);
    }
  };

  useEffect(() => {
    loadAll();
  }, [slug]);

  const handleComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeArticle || !commentBody.trim()) return;
    await apiRequest(`/content/articles/${activeArticle.slug}/comments`, {
      method: "POST",
      body: JSON.stringify({ body: commentBody }),
    });
    setCommentBody("");
    loadAll();
  };

  return (
    <Layout
      breadcrumbs={[
        { label: "Homepage", to: "/" },
        { label: "Career Hub", to: "/content" },
        ...(activeArticle ? [{ label: activeArticle.title }] : []),
      ]}
    >
      <SeoHead
        title={activeArticle ? activeArticle.title : "Career Articles & Downloadable Hiring Resources"}
        description={activeArticle ? activeArticle.summary : "Hiring insights, interview preparation guides, resume templates, and onboarding checklists."}
        canonicalPath={activeArticle ? `/content/articles/${activeArticle.slug}` : "/content"}
      />

      <div className="mx-auto max-w-7xl space-y-10 px-4 py-10 sm:px-6">
        {activeArticle ? (
          <div className="mx-auto max-w-3xl space-y-6">
            <Link to="/content" className="text-xs font-semibold text-[#0F766E] hover:underline">
              ← Back to Career Hub
            </Link>
            <article className="editorial-card p-8">
              <span className="font-mono-code rounded bg-[#F6F4EF] px-2.5 py-1 text-xs font-semibold text-[#0F766E]">
                {activeArticle.category}
              </span>
              <h1 className="font-display mt-3 text-4xl text-[#12161F]">{activeArticle.title}</h1>
              <p className="mt-2 text-xs text-[#525B6C]">
                By {activeArticle.author_name} · {new Date(activeArticle.published_at).toLocaleDateString()}
              </p>
              <div className="mt-6 whitespace-pre-line text-sm leading-relaxed text-[#12161F]">
                {activeArticle.content}
              </div>
            </article>

            <section className="editorial-card p-6">
              <h2 className="flex items-center gap-2 font-grotesk text-base font-bold">
                <MessageSquare className="h-4 w-4 text-[#0F766E]" /> Open Discussion ({activeArticle.comments?.length || 0})
              </h2>
              {user ? (
                <form onSubmit={handleComment} className="mt-4 flex gap-2">
                  <input
                    value={commentBody}
                    onChange={(e) => setCommentBody(e.target.value)}
                    placeholder="Share your experience or question..."
                    className="flex-1 rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-3 py-2 text-xs outline-none"
                  />
                  <button type="submit" className="rounded-xl bg-[#0F766E] px-4 py-2 text-xs font-semibold text-white">
                    Comment
                  </button>
                </form>
              ) : (
                <p className="mt-2 text-xs text-[#525B6C]">
                  <Link to="/auth" className="font-semibold text-[#0F766E] underline">Sign in</Link> to join the discussion.
                </p>
              )}
              <div className="mt-4 space-y-3">
                {activeArticle.comments?.map((c: any) => (
                  <div key={c.id} className="rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-3.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#12161F]">{c.author_name} ({c.author_role})</span>
                      <span className="text-[#525B6C]">{new Date(c.created_at).toLocaleDateString()}</span>
                    </div>
                    <p className="mt-1 text-[#12161F]">{c.body}</p>
                  </div>
                ))}
              </div>
            </section>
          </div>
        ) : (
          <>
            <div>
              <p className="font-mono-code text-xs font-semibold uppercase tracking-wider text-[#0F766E]">
                Editorial &amp; Toolkits
              </p>
              <h1 className="font-display mt-1 text-4xl text-[#12161F]">Career Articles &amp; Hiring Resources</h1>
            </div>

            <section>
              <h2 className="font-grotesk text-lg font-bold">Career Articles</h2>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                {articles.map((a) => (
                  <Link key={a.id} to={`/content/articles/${a.slug}`} className="editorial-card p-6">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono-code font-semibold text-[#0F766E]">{a.category}</span>
                      <span className="text-[#525B6C]">{a.comment_count} comments</span>
                    </div>
                    <h3 className="font-grotesk mt-2 text-lg font-bold text-[#12161F]">{a.title}</h3>
                    <p className="mt-2 text-xs leading-relaxed text-[#525B6C]">{a.summary}</p>
                    <p className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E]">
                      <BookOpen className="h-3.5 w-3.5" /> Read &amp; Comment →
                    </p>
                  </Link>
                ))}
              </div>
            </section>

            <section>
              <h2 className="font-grotesk text-lg font-bold">Downloadable Hiring Resources</h2>
              <div className="mt-4 grid gap-4 md:grid-cols-3">
                {resources.map((r) => (
                  <div key={r.id} className="editorial-card flex flex-col justify-between p-6">
                    <div>
                      <span className="font-mono-code rounded bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                        {r.resource_type}
                      </span>
                      <h3 className="font-grotesk mt-3 text-base font-bold">{r.title}</h3>
                      <p className="mt-1.5 text-xs text-[#525B6C]">{r.description}</p>
                    </div>
                    <a
                      href={`/api/v1/content/resources/${r.slug}/download`}
                      className="mt-5 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0B0F17] py-2.5 text-xs font-semibold text-white hover:bg-[#0F766E]"
                    >
                      <Download className="h-3.5 w-3.5" /> Download .{r.file_format} ({r.download_count})
                    </a>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </Layout>
  );
}
