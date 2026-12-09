from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.entities import ArticleComment, CareerArticle, HiringResource, User
from app.schemas.common import CommentCreateRequest


router = APIRouter(prefix="/content", tags=["Career Articles & Hiring Resources"])


@router.get("/articles")
def list_articles(category: str | None = None, db: Session = Depends(get_db)):
    query = db.query(CareerArticle)
    if category:
        query = query.filter(CareerArticle.category == category)
    articles = query.order_by(CareerArticle.published_at.desc()).all()
    return [
        {
            "id": a.id,
            "slug": a.slug,
            "title": a.title,
            "category": a.category,
            "summary": a.summary,
            "author_name": a.author_name,
            "tags": a.tags,
            "published_at": a.published_at,
            "comment_count": len(a.comments),
        }
        for a in articles
    ]


@router.get("/articles/{slug}")
def get_article_detail(slug: str, db: Session = Depends(get_db)):
    article = db.query(CareerArticle).filter(CareerArticle.slug == slug).first()
    if not article:
        raise HTTPException(status_code=404, detail="Article not found")
    return {
        "id": article.id,
        "slug": article.slug,
        "title": article.title,
        "category": article.category,
        "summary": article.summary,
        "content": article.content,
        "author_name": article.author_name,
        "tags": article.tags,
        "published_at": article.published_at,
        "comments": [
            {
                "id": c.id,
                "author_name": c.author_name,
                "author_role": c.author_role,
                "body": c.body,
                "created_at": c.created_at,
            }
            for c in sorted(article.comments, key=lambda x: x.created_at, reverse=True)
        ],
    }


@router.post("/articles/{slug}/comments", status_code=status.HTTP_201_CREATED)
def add_article_comment(
    slug: str,
    body: CommentCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    article = db.query(CareerArticle).filter(CareerArticle.slug == slug).first()
    if not article:
        raise HTTPException(status_code=404, detail="Article not found")

    comment = ArticleComment(
        article_id=article.id,
        user_id=current_user.id,
        author_name=current_user.full_name,
        author_role=current_user.role,
        body=body.body.strip(),
    )
    db.add(comment)
    db.commit()
    db.refresh(comment)
    return {
        "id": comment.id,
        "author_name": comment.author_name,
        "author_role": comment.author_role,
        "body": comment.body,
        "created_at": comment.created_at,
    }


@router.get("/resources")
def list_hiring_resources(db: Session = Depends(get_db)):
    resources = db.query(HiringResource).order_by(HiringResource.created_at.desc()).all()
    return [
        {
            "id": r.id,
            "slug": r.slug,
            "title": r.title,
            "resource_type": r.resource_type,
            "description": r.description,
            "file_format": r.file_format,
            "download_count": r.download_count,
        }
        for r in resources
    ]


@router.get("/resources/{slug}/download")
def download_hiring_resource(slug: str, db: Session = Depends(get_db)):
    resource = db.query(HiringResource).filter(HiringResource.slug == slug).first()
    if not resource:
        raise HTTPException(status_code=404, detail="Hiring resource not found")

    resource.download_count += 1
    db.commit()
    filename = f"{resource.slug}.{resource.file_format}"
    return Response(
        content=resource.content_markdown,
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
